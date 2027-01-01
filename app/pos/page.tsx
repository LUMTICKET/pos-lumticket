"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Eye, EyeOff, Settings } from "lucide-react";
import { useRouter } from "next/navigation";
import { api, ApiError, apiBlob, clearTokens, formatWhen, getToken, money, networkForMsisdn, normalizeMsisdn } from "@/lib/api";

type AgentMe = {
  agent: { id: number; name: string; email: string; phone: string; location: string; city: string; status: string; channelName: string };
  user: { id: number; name: string | null; email: string };
  balance?: number;
  fundsTotal?: number;
  salesTotal?: number;
};

type RouteRow = {
  id: number;
  operator: string;
  origin: string;
  destination: string;
  fromPrice: number;
  currency: string;
  duration: string | null;
};

type Schedule = {
  id: number;
  departureAt: string;
  seatsTotal: number;
  seatsSold: number;
  seatsLeft: number;
  price: number;
  currency: string;
  origin: string;
  destination: string;
  operator: string;
};

type SeatsInfo = { scheduleId: number; seatsTotal: number; taken: string[]; unassigned: number; seatsFree: number; maxPerOrder: number };

type TicketType = { id: number; name: string; price: number; currency: string; remaining: number; capacity: number; maxPerPurchase: number | null };

type EventRow = {
  id: number;
  title: string;
  subtitle: string | null;
  location: string | null;
  venue: string | null;
  city: string | null;
  startsAt: string;
  operator: string;
  fromPrice: number | null;
  currency: string;
  tickets: TicketType[];
};

type ParcelService = {
  id: number;
  name: string;
  description: string;
  originCoverage: string[];
  destinationCoverage: string[];
  acceptedParcelCategories: string[];
  pricingModel: "base_per_kg" | "flat" | "distance";
  baseFee: number;
  perKgFee: number;
  perKmFee: number;
  pickupSurcharge: number;
  handlingFee: number;
  insuranceRatePercent: number;
  currency: string;
  minimumWeightKg: number;
  maximumWeightKg: number;
  expectedDeliveryMinDays: number;
  expectedDeliveryMaxDays: number;
  pickupEnabled: boolean;
  localDelivery: boolean;
  declaredValueLimit: number | null;
  operator?: { businessName?: string; city?: string | null };
};

type ParcelQuote = {
  base: number;
  weight: number;
  distance: number;
  pickup: number;
  handling: number;
  insurance: number;
  total: number;
  currency: string;
};

type ParcelDraft = {
  senderName: string;
  senderPhone: string;
  recipientName: string;
  recipientPhone: string;
  origin: string;
  destination: string;
  deliveryAddress: string;
  category: string;
  weightKg: string;
  pickupType: "drop_off" | "pickup";
  pickupAddress: string;
  distanceKm: string;
  addHandling: boolean;
  insured: boolean;
  declaredValue: string;
  itemDescription: string;
};

const EMPTY_PARCEL: ParcelDraft = {
  senderName: "",
  senderPhone: "",
  recipientName: "",
  recipientPhone: "",
  origin: "",
  destination: "",
  deliveryAddress: "",
  category: "",
  weightKg: "",
  pickupType: "drop_off",
  pickupAddress: "",
  distanceKm: "",
  addHandling: false,
  insured: false,
  declaredValue: "",
  itemDescription: "",
};

type SaleResult = { paymentId: number; amount: number; currency: string; seats?: string[]; quantity?: number };

type PollResult = {
  status: string;
  booking?: { reference: string; title: string; amount: number; currency: string; scheduledFor: string; detail: string | null };
  parcel?: { reference: string };
  tickets?: { reference: string; seat?: string }[];
  problem?: string;
};

type TicketView = {
  bookingReference: string;
  kind?: string;
  title: string;
  detail: string;
  amount: number;
  currency: string;
  scheduledFor: string;
  passengerLabel?: string;
  passengerName: string;
  recipientName?: string;
  tickets: { index: number; reference: string; seat: string | null; title: string; place: string; when: string; total: string }[];
};

type SaleRow = {
  id: number;
  reference: string;
  kind: string;
  title: string;
  detail: string;
  amount: number;
  currency: string;
  status: string;
  scheduledFor: string;
  createdAt: string;
  paymentId: number | null;
  paymentStatus: string;
  paymentMethod: string;
  paymentReference: string;
};

const METHODS = [
  { value: "tnm", label: "TNM Mpamba" },
  { value: "airtel", label: "Airtel Money" },
];

const PARCEL_CATEGORY_OPTIONS = [
  { value: "documents", label: "Documents" },
  { value: "clothing", label: "Clothing" },
  { value: "electronics", label: "Electronics" },
  { value: "food", label: "Food" },
  { value: "cosmetics", label: "Cosmetics" },
  { value: "books", label: "Books" },
  { value: "household", label: "Household" },
  { value: "fragile", label: "Fragile" },
  { value: "auto_parts", label: "Auto parts" },
  { value: "medical_supplies", label: "Medical supplies" },
  { value: "general_goods", label: "General goods" },
];

const methodLabel = (m: string) => METHODS.find((x) => x.value === m)?.label ?? m;

function queryString(params: Record<string, string | undefined>) {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value && value.trim()) sp.set(key, value.trim());
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}

/** YYYY-MM-DD of a date in this computer's time zone (the same format as the date picker). */
function localDateKey(value: string | Date) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function PosPage() {
  const router = useRouter();
  const [me, setMe] = useState<AgentMe | null>(null);
  const [bootError, setBootError] = useState("");

  const [tab, setTab] = useState<"sell" | "today">("sell");
  const [category, setCategory] = useState<"buses" | "events" | "parcels">("buses");

  const [busFrom, setBusFrom] = useState("");
  const [busTo, setBusTo] = useState("");
  const [busDate, setBusDate] = useState("");
  const [eventQuery, setEventQuery] = useState("");
  const [eventCity, setEventCity] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [parcelFrom, setParcelFrom] = useState("");
  const [parcelTo, setParcelTo] = useState("");
  const [parcelCategory, setParcelCategory] = useState("");
  const [routes, setRoutes] = useState<RouteRow[]>([]);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [parcelServices, setParcelServices] = useState<ParcelService[]>([]);
  const [selectedParcel, setSelectedParcel] = useState<ParcelService | null>(null);
  const [parcelDraft, setParcelDraft] = useState<ParcelDraft>(EMPTY_PARCEL);
  const [parcelQuote, setParcelQuote] = useState<ParcelQuote | null>(null);
  const [quoteBusy, setQuoteBusy] = useState(false);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [seatsInfo, setSeatsInfo] = useState<SeatsInfo | null>(null);
  const [selectedRoute, setSelectedRoute] = useState<RouteRow | null>(null);
  const [selectedSchedule, setSelectedSchedule] = useState<Schedule | null>(null);
  const [selectedSeats, setSelectedSeats] = useState<string[]>([]);
  const [selectedEvent, setSelectedEvent] = useState<EventRow | null>(null);
  const [selectedTicketType, setSelectedTicketType] = useState<TicketType | null>(null);
  const [quantity, setQuantity] = useState(1);

  const [passengerName, setPassengerName] = useState("");
  const [method, setMethod] = useState("tnm");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [pay, setPay] = useState<{ paymentId: number; label: string; amount: number; phone: string; method: string } | null>(null);
  const [payPhase, setPayPhase] = useState<"waiting" | "failed">("waiting");
  const [payError, setPayError] = useState("");

  const [view, setView] = useState<{ info: TicketView; images: string[]; loading: boolean } | null>(null);
  const imagesRef = useRef<string[]>([]);

  const [sales, setSales] = useState<SaleRow[]>([]);
  const [salesLoading, setSalesLoading] = useState(false);

  const [showChangePassword, setShowChangePassword] = useState(false);
  const [cpCurrent, setCpCurrent] = useState("");
  const [cpNew, setCpNew] = useState("");
  const [cpConfirm, setCpConfirm] = useState("");
  const [cpBusy, setCpBusy] = useState(false);
  const [cpError, setCpError] = useState("");
  const [cpNotice, setCpNotice] = useState("");

  const [balanceRevealed, setBalanceRevealed] = useState(false);
  const [balancePrompt, setBalancePrompt] = useState(false);
  const [balancePassword, setBalancePassword] = useState("");
  const [balanceBusy, setBalanceBusy] = useState(false);
  const [balanceError, setBalanceError] = useState("");

  const releaseImages = useCallback(() => {
    imagesRef.current.forEach((url) => URL.revokeObjectURL(url));
    imagesRef.current = [];
  }, []);

  const signOut = useCallback(async () => {
    try {
      await api("/api/auth/logout", { method: "POST" });
    } catch {
      /* ignore */
    }
    clearTokens();
    releaseImages();
    router.replace("/login");
  }, [router, releaseImages]);

  // Load the signed-in agent once.
  useEffect(() => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }
    api<AgentMe>("/api/agent-pos/me")
      .then((data) => {
        setMe(data);
        setMethod(networkForMsisdn(normalizeMsisdn(data.agent.phone)));
      })
      .catch((err) => {
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          clearTokens();
          router.replace("/login");
          return;
        }
        setBootError(err instanceof Error ? err.message : "Could not load your agent account.");
      });
  }, [router]);

  const loadRoutes = useCallback(async (f: { origin?: string; destination?: string; date?: string } = {}) => {
    setBusy(true);
    setError("");
    try {
      const qs = queryString({ origin: f.origin, destination: f.destination, date: f.date });
      const data = await api<{ routes: RouteRow[] }>(`/api/catalog/routes${qs}`);
      setRoutes(data.routes ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load trips.");
    } finally {
      setBusy(false);
    }
  }, []);

  const loadEvents = useCallback(async (f: { q?: string; city?: string; date?: string } = {}) => {
    setBusy(true);
    setError("");
    try {
      const qs = queryString({ q: f.q, city: f.city, date: f.date });
      const data = await api<{ events: EventRow[] }>(`/api/catalog/events${qs}`);
      setEvents(data.events ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load events.");
    } finally {
      setBusy(false);
    }
  }, []);

  const loadParcels = useCallback(async (f: { origin?: string; destination?: string; category?: string } = {}) => {
    setBusy(true);
    setError("");
    try {
      const qs = queryString({ origin: f.origin, destination: f.destination, category: f.category });
      const data = await api<{ parcelServices: ParcelService[] }>(`/api/catalog/parcel-services${qs}`);
      setParcelServices(data.parcelServices ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load parcel services.");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!me) return;
    loadRoutes();
    loadEvents();
    loadParcels();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.agent.id]);

  // Re-read the agent's balance (recorded funds minus sales) from the server.
  const refreshMe = useCallback(async () => {
    try {
      const data = await api<AgentMe>("/api/agent-pos/me");
      setMe(data);
    } catch {
      /* keep the balance already shown */
    }
  }, []);

  async function handleChangePassword() {
    setCpError("");
    setCpNotice("");
    if (!cpCurrent) return setCpError("Enter your current password.");
    if (cpNew.length < 8) return setCpError("New password must be at least 8 characters.");
    if (cpNew !== cpConfirm) return setCpError("The two passwords do not match.");
    setCpBusy(true);
    try {
      await api("/api/auth/change-password", { method: "POST", body: { currentPassword: cpCurrent, newPassword: cpNew } });
      setCpNotice("Password changed.");
      setCpCurrent("");
      setCpNew("");
      setCpConfirm("");
    } catch (err) {
      setCpError(err instanceof Error ? err.message : "Could not change password.");
    } finally {
      setCpBusy(false);
    }
  }

  async function revealBalance() {
    setBalanceError("");
    if (!balancePassword) return setBalanceError("Enter your password.");
    setBalanceBusy(true);
    try {
      const res = await api<{ ok: boolean }>("/api/auth/verify-password", { method: "POST", body: { password: balancePassword } });
      if (res.ok) {
        setBalanceRevealed(true);
        setBalancePrompt(false);
        setBalancePassword("");
      } else {
        setBalanceError("Wrong password.");
      }
    } catch (err) {
      setBalanceError(err instanceof Error ? err.message : "Could not verify password.");
    } finally {
      setBalanceBusy(false);
    }
  }

  // Hide the balance again 30 seconds after it is revealed.
  useEffect(() => {
    if (!balanceRevealed) return;
    const timer = setTimeout(() => setBalanceRevealed(false), 30000);
    return () => clearTimeout(timer);
  }, [balanceRevealed]);

  const loadSales = useCallback(async () => {
    setSalesLoading(true);
    setError("");
    try {
      const data = await api<{ sales: SaleRow[] }>("/api/agent-pos/sales");
      setSales(data.sales ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load today's sales.");
    } finally {
      setSalesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (me && tab === "today") loadSales();
  }, [me, tab, loadSales]);

  const openTicket = useCallback(
    async (bookingReference: string) => {
      setError("");
      setBusy(true);
      releaseImages();
      try {
        const info = await api<TicketView>(`/api/agent-pos/tickets/${encodeURIComponent(bookingReference)}`);
        setView({ info, images: [], loading: true });
        const urls: string[] = [];
        for (const t of info.tickets) {
          const blob = await apiBlob(`/api/agent-pos/tickets/${encodeURIComponent(bookingReference)}/image?i=${t.index}`);
          urls.push(URL.createObjectURL(blob));
          imagesRef.current = urls;
          setView({ info, images: [...urls], loading: t.index < info.tickets.length - 1 });
        }
        setView({ info, images: urls, loading: false });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not load the ticket.");
      } finally {
        setBusy(false);
      }
    },
    [releaseImages]
  );

  // Poll a pending payment until PayChangu confirms it or it fails.
  useEffect(() => {
    if (!pay) return;
    let stop = false;
    const check = async () => {
      try {
        const res = await api<PollResult>(`/api/agent-pos/sales/${pay.paymentId}`);
        if (stop) return;
        if (res.status === "succeeded") {
          stop = true;
          setPay(null);
          refreshMe();
          if (res.booking) {
            setNotice(`Sale complete for ${res.booking.reference}.`);
            await openTicket(res.booking.reference);
          } else if (res.parcel) {
            setNotice(`Parcel sale complete for ${res.parcel.reference}.`);
            await openTicket(`PARCEL-${res.parcel.reference}`);
          } else {
            setError("The payment went through but the ticket could not be issued. This sale is flagged for review. Do not charge again.");
          }
        } else if (res.status === "failed" || res.status === "cancelled") {
          setPayPhase("failed");
          setPayError("The mobile money payment did not go through. You can try again.");
        }
      } catch {
        /* keep polling; a short network drop must not end the sale */
      }
    };
    check();
    const timer = setInterval(check, 3000);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [pay, openTicket, refreshMe]);

  function resetSale() {
    releaseImages();
    setView(null);
    setPay(null);
    setPayPhase("waiting");
    setPayError("");
    setSelectedRoute(null);
    setSelectedSchedule(null);
    setSeatsInfo(null);
    setSelectedSeats([]);
    setSelectedEvent(null);
    setSelectedTicketType(null);
    setQuantity(1);
    setPassengerName("");
    setMethod(networkForMsisdn(normalizeMsisdn(me?.agent.phone)));
    setError("");
    setNotice("");
    setSchedules([]);
    setSelectedParcel(null);
    setParcelDraft(EMPTY_PARCEL);
    setParcelQuote(null);
    setQuoteBusy(false);
  }

  async function openRoute(route: RouteRow) {
    setError("");
    setSelectedRoute(route);
    setSchedules([]);
    setBusy(true);
    try {
      const data = await api<{ schedules: Schedule[] }>(`/api/catalog/schedules?routeId=${route.id}`);
      setSchedules(data.schedules ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load departures.");
    } finally {
      setBusy(false);
    }
  }

  async function openSchedule(schedule: Schedule) {
    setError("");
    setSelectedSchedule(schedule);
    setSelectedSeats([]);
    setBusy(true);
    try {
      const data = await api<SeatsInfo>(`/api/catalog/schedules/${schedule.id}/seats`);
      setSeatsInfo(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the seats.");
    } finally {
      setBusy(false);
    }
  }

  function toggleSeat(seat: string) {
    if (!seatsInfo) return;
    if (selectedSeats.includes(seat)) {
      setSelectedSeats(selectedSeats.filter((s) => s !== seat));
      return;
    }
    if (selectedSeats.length >= Math.min(6, seatsInfo.maxPerOrder || 6)) {
      setError(`You can pick at most ${Math.min(6, seatsInfo.maxPerOrder || 6)} seats in one sale.`);
      return;
    }
    setError("");
    setSelectedSeats([...selectedSeats, seat].sort((a, b) => Number(a) - Number(b)));
  }

  const busTotal = selectedSchedule ? selectedSchedule.price * selectedSeats.length : 0;
  const eventTotal = selectedTicketType ? selectedTicketType.price * quantity : 0;

  async function startBusSale() {
    if (!selectedSchedule) return;
    setError("");
    if (!selectedSeats.length) return setError("Pick at least one seat.");
    if (!passengerName.trim()) return setError("Enter the passenger name.");
    const payer = normalizeMsisdn(me?.agent.phone);
    if (!payer) return setError("Your agent account has no transaction number. Ask Lumticket support to add your number.");
    const balanceNow = me?.balance ?? 0;
    if (busTotal > balanceNow) {
      return setError(`Not enough balance. Your balance is ${money(balanceNow)} and this sale is ${money(busTotal)}. Ask admin to record funds for your number.`);
    }
    setBusy(true);
    try {
      const res = await api<SaleResult>("/api/agent-pos/sales", {
        method: "POST",
        body: {
          kind: "bus",
          scheduleId: selectedSchedule.id,
          seats: selectedSeats,
          passengerName: passengerName.trim(),
          method,
        },
      });
      setPayPhase("waiting");
      setPayError("");
      setPay({
        paymentId: res.paymentId,
        label: `${selectedSchedule.origin} → ${selectedSchedule.destination} · Seat ${selectedSeats.join(", ")}`,
        amount: res.amount,
        phone: payer,
        method,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start the payment.");
    } finally {
      setBusy(false);
    }
  }

  async function startEventSale() {
    if (!selectedTicketType) return;
    setError("");
    if (!passengerName.trim()) return setError("Enter the customer name.");
    const payer = normalizeMsisdn(me?.agent.phone);
    if (!payer) return setError("Your agent account has no transaction number. Ask Lumticket support to add your number.");
    const balanceNow = me?.balance ?? 0;
    if (eventTotal > balanceNow) {
      return setError(`Not enough balance. Your balance is ${money(balanceNow)} and this sale is ${money(eventTotal)}. Ask admin to record funds for your number.`);
    }
    setBusy(true);
    try {
      const res = await api<SaleResult>("/api/agent-pos/sales", {
        method: "POST",
        body: {
          kind: "event",
          ticketTypeId: selectedTicketType.id,
          quantity,
          passengerName: passengerName.trim(),
          method,
        },
      });
      setPayPhase("waiting");
      setPayError("");
      setPay({
        paymentId: res.paymentId,
        label: `${selectedEvent?.title ?? "Event"} · ${quantity} x ${selectedTicketType.name}`,
        amount: res.amount,
        phone: payer,
        method,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start the payment.");
    } finally {
      setBusy(false);
    }
  }

  function changeParcel(patch: Partial<ParcelDraft>) {
    setParcelDraft((d) => ({ ...d, ...patch }));
    setParcelQuote(null);
  }

  async function getParcelQuote() {
    if (!selectedParcel) return;
    setError("");
    const weight = Number(parcelDraft.weightKg);
    if (!Number.isFinite(weight) || weight <= 0) return setError("Enter the parcel weight in kg.");
    if (selectedParcel.pricingModel === "distance") {
      const km = Number(parcelDraft.distanceKm);
      if (!Number.isFinite(km) || km <= 0) return setError("Enter the distance in km for this service.");
    }
    setQuoteBusy(true);
    try {
      const body: Record<string, unknown> = {
        weightKg: weight,
        pickupType: parcelDraft.pickupType,
        addHandling: parcelDraft.addHandling,
        insured: parcelDraft.insured,
        declaredValue: parcelDraft.declaredValue ? Number(parcelDraft.declaredValue) : 0,
      };
      if (selectedParcel.pricingModel === "distance") body.distanceKm = Number(parcelDraft.distanceKm);
      const res = await api<{ quote: ParcelQuote }>(`/api/catalog/parcel-services/${selectedParcel.id}/quote`, {
        method: "POST",
        body,
      });
      setParcelQuote(res.quote);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not get the parcel price.");
    } finally {
      setQuoteBusy(false);
    }
  }

  async function startParcelSale() {
    if (!selectedParcel) return;
    setError("");
    const d = parcelDraft;
    if (!parcelQuote) return setError("Get the parcel price first.");
    if (!d.senderName.trim()) return setError("Enter the sender name.");
    if (!d.senderPhone.trim()) return setError("Enter the sender phone number.");
    if (!d.recipientName.trim()) return setError("Enter the recipient name.");
    if (!d.recipientPhone.trim()) return setError("Enter the recipient phone number.");
    if (!d.origin.trim()) return setError("Enter the pick-up town or city.");
    if (!d.destination.trim()) return setError("Enter the delivery town or city.");
    if (!d.category) return setError("Choose the parcel category.");
    if (!d.deliveryAddress.trim()) return setError("Enter the delivery address.");
    if (d.pickupType === "pickup" && !d.pickupAddress.trim()) return setError("Enter the pick-up address.");
    const payer = normalizeMsisdn(me?.agent.phone);
    if (!payer) return setError("Your agent account has no transaction number. Ask Lumticket support to add your number.");
    const balanceNow = me?.balance ?? 0;
    if (parcelQuote.total > balanceNow) {
      return setError(`Not enough balance. Your balance is ${money(balanceNow)} and this sale is ${money(parcelQuote.total)}. Ask admin to record funds for your number.`);
    }
    setBusy(true);
    try {
      const body: Record<string, unknown> = {
        kind: "parcel",
        serviceId: selectedParcel.id,
        senderName: d.senderName.trim(),
        senderPhone: d.senderPhone.trim(),
        recipientName: d.recipientName.trim(),
        recipientPhone: d.recipientPhone.trim(),
        origin: d.origin.trim(),
        destination: d.destination.trim(),
        deliveryAddress: d.deliveryAddress.trim(),
        category: d.category,
        weightKg: Number(d.weightKg),
        pickupType: d.pickupType,
        addHandling: d.addHandling,
        insured: d.insured,
        declaredValue: d.declaredValue ? Number(d.declaredValue) : 0,
        itemDescription: d.itemDescription.trim() || undefined,
        method,
      };
      if (d.pickupType === "pickup") body.pickupAddress = d.pickupAddress.trim();
      if (selectedParcel.pricingModel === "distance") body.distanceKm = Number(d.distanceKm);
      const res = await api<SaleResult>("/api/agent-pos/sales", { method: "POST", body });
      setPayPhase("waiting");
      setPayError("");
      setPay({
        paymentId: res.paymentId,
        label: `Parcel · ${d.origin.trim()} → ${d.destination.trim()}`,
        amount: res.amount,
        phone: payer,
        method,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start the payment.");
    } finally {
      setBusy(false);
    }
  }

  if (bootError) {
    return (
      <main className="pos-main">
        <div className="banner error">{bootError}</div>
        <div className="btn-row">
          <button className="btn navy" onClick={() => location.reload()}>
            Try again
          </button>
          <button className="btn" onClick={signOut}>
            Sign out
          </button>
        </div>
      </main>
    );
  }

  if (!me) {
    return (
      <div className="login-wrap">
        <div className="muted">Loading your agent account…</div>
      </div>
    );
  }

  const counterLabel = me.agent.channelName || me.agent.city || me.agent.name;
  const balance = me.balance ?? 0;
  const agentPhone = normalizeMsisdn(me.agent.phone);
  const visibleSchedules = busDate ? schedules.filter((s) => localDateKey(s.departureAt) === busDate) : schedules;
  const currentSaleTotal =
    selectedSchedule && seatsInfo
      ? busTotal
      : selectedEvent && selectedTicketType
        ? eventTotal
        : selectedParcel && parcelQuote
          ? parcelQuote.total
          : 0;

  return (
    <div>
      <header className="pos-header">
        <div className="brand">
          <div className="logo">
            Lum<span>ticket</span>
          </div>
          <strong>POS</strong>
          <span className="counter">{me.agent.name}</span>
          <span className="counter">Agent number: {me.agent.phone || "—"}</span>
          <span className="balance-chip">Balance: {balanceRevealed ? money(balance) : "••••••"}</span>
          <button
            className="btn ghost"
            type="button"
            aria-label={balanceRevealed ? "Hide balance" : "View balance"}
            onClick={() => (balanceRevealed ? setBalanceRevealed(false) : setBalancePrompt(true))}
          >
            {balanceRevealed ? "Hide" : "View"}
          </button>
        </div>
        <nav className="pos-nav">
          <button
            className={tab === "sell" ? "active" : ""}
            onClick={() => {
              setTab("sell");
              refreshMe();
            }}
          >
            Sell
          </button>
          <button
            className={tab === "today" ? "active" : ""}
            onClick={() => {
              resetSale();
              setTab("today");
            }}
          >
            Today
          </button>
          <button type="button" onClick={() => router.push("/settings")}>
            <Settings size={16} /> Settings
          </button>
          <button onClick={signOut}>Lock</button>
        </nav>
      </header>

      <main className="pos-main">
        {notice ? <div className="banner ok">{notice}</div> : null}
        {error ? <div className="banner error">{error}</div> : null}
        {tab === "sell" && !view && !pay && !agentPhone ? (
          <div className="banner error">
            Your agent account has no transaction number. Ask Lumticket support to add your number before you sell.
          </div>
        ) : null}
        {tab === "sell" && !view && !pay && agentPhone && balance <= 0 ? (
          <div className="banner error">Your balance is {money(balance)}. Ask admin to record funds for your number to sell again.</div>
        ) : null}

        <div className="card" style={{ marginBottom: 12 }}>
          <div className="card-title">Counter</div>
          <div className="muted small">Agent: {me.agent.name}</div>
          <div className="muted small">Agent number: {me.agent.phone || "—"}</div>
          <div className="btn-row" style={{ alignItems: "center" }}>
            <span className="balance-chip">Balance: {balanceRevealed ? money(balance) : "••••••"}</span>
            <button
              className="btn ghost"
              type="button"
              aria-label={balanceRevealed ? "Hide balance" : "View balance"}
              onClick={() => (balanceRevealed ? setBalanceRevealed(false) : setBalancePrompt(true))}
            >
              {balanceRevealed ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>

        {tab === "today" ? (
          <TodayPanel
            sales={sales}
            loading={salesLoading}
            onRefresh={loadSales}
            onOpen={(reference) => {
              setTab("sell");
              openTicket(reference);
            }}
          />
        ) : view ? (
          <TicketPanel
            view={view}
            onPrint={() => window.print()}
            onDone={() => {
              resetSale();
              setTab("sell");
            }}
          />
        ) : pay ? (
          <PayPanel
            pay={pay}
            phase={payPhase}
            error={payError}
            onCancel={() => {
              setPay(null);
              setPayPhase("waiting");
              setPayError("");
            }}
            onRetry={() => {
              setPay(null);
              setPayPhase("waiting");
              setPayError("");
            }}
          />
        ) : (
          <>
            <div className="pills">
              <button className={`pill ${category === "buses" ? "active" : ""}`} onClick={() => { setCategory("buses"); setError(""); }}>
                Buses
              </button>
              <button className={`pill ${category === "events" ? "active" : ""}`} onClick={() => { setCategory("events"); setError(""); }}>
                Events
              </button>
              <button className={`pill ${category === "parcels" ? "active" : ""}`} onClick={() => { setCategory("parcels"); setError(""); }}>
                Parcels
              </button>
            </div>

            <div className="row-split">
              <div className="col-main">
                {category === "buses" ? (
                  <form
                    className="search-row"
                    onSubmit={(e) => {
                      e.preventDefault();
                      loadRoutes({ origin: busFrom, destination: busTo, date: busDate });
                    }}
                  >
                    <label className="field">
                      From
                      <input value={busFrom} onChange={(e) => setBusFrom(e.target.value)} placeholder="e.g. Blantyre" />
                    </label>
                    <label className="field">
                      To
                      <input value={busTo} onChange={(e) => setBusTo(e.target.value)} placeholder="e.g. Lilongwe" />
                    </label>
                    <label className="field">
                      Departure date
                      <input type="date" value={busDate} onChange={(e) => setBusDate(e.target.value)} />
                    </label>
                    <button className="btn navy" type="submit" disabled={busy}>
                      {busy ? "Searching…" : "Search buses"}
                    </button>
                    <button
                      className="btn ghost"
                      type="button"
                      onClick={() => {
                        setBusFrom("");
                        setBusTo("");
                        setBusDate("");
                        loadRoutes();
                      }}
                    >
                      Clear
                    </button>
                  </form>
                ) : category === "events" ? (
                  <form
                    className="search-row"
                    onSubmit={(e) => {
                      e.preventDefault();
                      loadEvents({ q: eventQuery, city: eventCity, date: eventDate });
                    }}
                  >
                    <label className="field">
                      Event or venue
                      <input value={eventQuery} onChange={(e) => setEventQuery(e.target.value)} placeholder="e.g. Concert, summit" />
                    </label>
                    <label className="field">
                      Location
                      <input value={eventCity} onChange={(e) => setEventCity(e.target.value)} placeholder="e.g. Lilongwe" />
                    </label>
                    <label className="field">
                      Date
                      <input type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} />
                    </label>
                    <button className="btn navy" type="submit" disabled={busy}>
                      {busy ? "Searching…" : "Search events"}
                    </button>
                    <button
                      className="btn ghost"
                      type="button"
                      onClick={() => {
                        setEventQuery("");
                        setEventCity("");
                        setEventDate("");
                        loadEvents();
                      }}
                    >
                      Clear
                    </button>
                  </form>
                ) : (
                  <form
                    className="search-row"
                    onSubmit={(e) => {
                      e.preventDefault();
                      loadParcels({ origin: parcelFrom, destination: parcelTo, category: parcelCategory });
                    }}
                  >
                    <label className="field">
                      Collect from
                      <input value={parcelFrom} onChange={(e) => setParcelFrom(e.target.value)} placeholder="e.g. Blantyre" />
                    </label>
                    <label className="field">
                      Deliver to
                      <input value={parcelTo} onChange={(e) => setParcelTo(e.target.value)} placeholder="e.g. Lilongwe" />
                    </label>
                    <label className="field">
                      Parcel category
                      <select value={parcelCategory} onChange={(e) => setParcelCategory(e.target.value)}>
                        <option value="">Any category</option>
                        {PARCEL_CATEGORY_OPTIONS.map((c) => (
                          <option key={c.value} value={c.value}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button className="btn navy" type="submit" disabled={busy}>
                      {busy ? "Searching…" : "Find parcel services"}
                    </button>
                    <button
                      className="btn ghost"
                      type="button"
                      onClick={() => {
                        setParcelFrom("");
                        setParcelTo("");
                        setParcelCategory("");
                        loadParcels();
                      }}
                    >
                      Clear
                    </button>
                  </form>
                )}

                {category === "buses" ? (
                  selectedSchedule && seatsInfo ? (
                    <>
                      <div className="card">
                        <div className="card-title">
                          {selectedSchedule.origin} → {selectedSchedule.destination} · {formatWhen(selectedSchedule.departureAt)}
                        </div>
                        <div className="muted">
                          {selectedSchedule.operator} · {money(selectedSchedule.price, selectedSchedule.currency)} per seat · {seatsInfo.seatsFree} free
                        </div>
                        <div className="seat-grid">
                          {Array.from({ length: seatsInfo.seatsTotal }, (_, i) => String(i + 1)).map((seat) => {
                            const taken = seatsInfo.taken.includes(seat);
                            const selected = selectedSeats.includes(seat);
                            return (
                              <button
                                key={seat}
                                type="button"
                                className={`seat ${taken ? "taken" : ""} ${selected ? "selected" : ""}`}
                                disabled={taken}
                                onClick={() => toggleSeat(seat)}
                                aria-label={`Seat ${seat}`}
                              >
                                {taken ? "×" : selected ? `✓${seat}` : seat}
                              </button>
                            );
                          })}
                        </div>
                        <div className="seat-legend">
                          <span><i style={{ background: "#fff", border: "1px solid var(--navy)" }} />Free</span>
                          <span><i style={{ background: "var(--navy)" }} />Selected</span>
                          <span><i style={{ background: "#c9cfda" }} />Taken</span>
                        </div>
                        <div className="btn-row">
                          <button
                            className="btn ghost"
                            type="button"
                            onClick={() => {
                              setSelectedSchedule(null);
                              setSeatsInfo(null);
                              setSelectedSeats([]);
                            }}
                          >
                            Back to departures
                          </button>
                        </div>
                      </div>

                      <div className="card">
                        <div className="card-title">Passenger and payment</div>
                        <div className="grid-2">
                          <label className="field">
                            Passenger name
                            <input value={passengerName} onChange={(e) => setPassengerName(e.target.value)} placeholder="e.g. Mary Banda" />
                          </label>
                          <label className="field">
                            Mobile money network
                            <select value={method} onChange={(e) => setMethod(e.target.value)}>
                              {METHODS.map((m) => (
                                <option key={m.value} value={m.value}>
                                  {m.label}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>
                        <div className="muted small">
                          Payment comes from your agent number <strong>{me.agent.phone || "—"}</strong> ({methodLabel(method)}). PayChangu
                          sends a PIN prompt to your phone. The money goes to the operator&apos;s merchant account and the ticket is issued after
                          the payment is confirmed.
                        </div>
                      </div>
                    </>
                  ) : selectedRoute ? (
                    <div className="grid-2">
                      {visibleSchedules.length === 0 && !busy ? (
                        <div className="muted">
                          {busDate ? `No departures on ${busDate} for this route.` : "No upcoming departures for this route."}
                        </div>
                      ) : null}
                      {visibleSchedules.map((s) => (
                        <button key={s.id} className="tile" type="button" onClick={() => openSchedule(s)}>
                          <strong>{formatWhen(s.departureAt)}</strong>
                          <span>
                            {s.origin} → {s.destination} · {money(s.price, s.currency)}
                          </span>
                          <span>
                            {s.operator} · {s.seatsLeft} seats left
                          </span>
                        </button>
                      ))}
                      <div style={{ gridColumn: "1 / -1" }}>
                        <button className="btn ghost" type="button" onClick={() => { setSelectedRoute(null); setSchedules([]); }}>
                          Back to routes
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="grid-2">
                      {routes.length === 0 && !busy ? <div className="muted">No routes on sale right now.</div> : null}
                      {routes.map((r) => (
                        <button key={r.id} className="tile" type="button" onClick={() => openRoute(r)}>
                          <strong>
                            {r.origin} → {r.destination}
                          </strong>
                          <span>
                            {r.operator} · {money(r.fromPrice, r.currency)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )
                ) : category === "parcels" ? (
                  selectedParcel ? (
                    <div className="card">
                      <div className="card-title">{selectedParcel.name}</div>
                      <div className="muted">
                        {selectedParcel.operator?.businessName ? `${selectedParcel.operator.businessName} · ` : ""}
                        {selectedParcel.originCoverage.join(", ") || "Malawi"} → {selectedParcel.destinationCoverage.join(", ") || "Nationwide"} ·{" "}
                        {selectedParcel.expectedDeliveryMinDays}–{selectedParcel.expectedDeliveryMaxDays} days · min {selectedParcel.minimumWeightKg} kg, max{" "}
                        {selectedParcel.maximumWeightKg} kg
                      </div>

                      <div className="grid-2">
                        <label className="field">
                          Sender name
                          <input value={parcelDraft.senderName} onChange={(e) => changeParcel({ senderName: e.target.value })} placeholder="e.g. Mary Banda" />
                        </label>
                        <label className="field">
                          Sender phone
                          <input value={parcelDraft.senderPhone} onChange={(e) => changeParcel({ senderPhone: e.target.value })} placeholder="0999 123 456" inputMode="tel" />
                        </label>
                        <label className="field">
                          Recipient name
                          <input value={parcelDraft.recipientName} onChange={(e) => changeParcel({ recipientName: e.target.value })} placeholder="e.g. John Phiri" />
                        </label>
                        <label className="field">
                          Recipient phone
                          <input value={parcelDraft.recipientPhone} onChange={(e) => changeParcel({ recipientPhone: e.target.value })} placeholder="0999 123 456" inputMode="tel" />
                        </label>
                        <label className="field">
                          Pick-up town or city
                          <input value={parcelDraft.origin} onChange={(e) => changeParcel({ origin: e.target.value })} placeholder="e.g. Lilongwe" />
                        </label>
                        <label className="field">
                          Delivery town or city
                          <input value={parcelDraft.destination} onChange={(e) => changeParcel({ destination: e.target.value })} placeholder="e.g. Blantyre" />
                        </label>
                        <label className="field">
                          Parcel category
                          <select value={parcelDraft.category} onChange={(e) => changeParcel({ category: e.target.value })}>
                            <option value="">Choose a category</option>
                            {selectedParcel.acceptedParcelCategories.map((c) => (
                              <option key={c} value={c}>
                                {c.replace(/_/g, " ")}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="field">
                          Weight (kg)
                          <input type="number" min="0.01" step="0.01" value={parcelDraft.weightKg} onChange={(e) => changeParcel({ weightKg: e.target.value })} placeholder="e.g. 2.5" />
                        </label>
                        {selectedParcel.pricingModel === "distance" ? (
                          <label className="field">
                            Distance (km)
                            <input type="number" min="0.1" step="0.1" value={parcelDraft.distanceKm} onChange={(e) => changeParcel({ distanceKm: e.target.value })} placeholder="e.g. 350" />
                          </label>
                        ) : null}
                        {selectedParcel.pickupEnabled ? (
                          <label className="field">
                            Pick-up type
                            <select
                              value={parcelDraft.pickupType}
                              onChange={(e) => changeParcel({ pickupType: e.target.value as "drop_off" | "pickup" })}
                            >
                              <option value="drop_off">Customer brings the parcel to the branch</option>
                              <option value="pickup">Collect from the sender&apos;s address</option>
                            </select>
                          </label>
                        ) : null}
                        {parcelDraft.pickupType === "pickup" && selectedParcel.pickupEnabled ? (
                          <label className="field">
                            Pick-up address
                            <input value={parcelDraft.pickupAddress} onChange={(e) => changeParcel({ pickupAddress: e.target.value })} placeholder="Street, landmark, area" />
                          </label>
                        ) : null}
                        <label className="field">
                          Delivery address
                          <input value={parcelDraft.deliveryAddress} onChange={(e) => changeParcel({ deliveryAddress: e.target.value })} placeholder="Street, landmark, area" />
                        </label>
                        <label className="field">
                          Item description (optional)
                          <input value={parcelDraft.itemDescription} onChange={(e) => changeParcel({ itemDescription: e.target.value })} placeholder="e.g. Laptop bag" />
                        </label>
                        {selectedParcel.insuranceRatePercent > 0 ? (
                          <>
                            <label className="field">
                              Declared value (MWK, optional)
                              <input
                                type="number"
                                min="0"
                                step="1"
                                value={parcelDraft.declaredValue}
                                onChange={(e) => changeParcel({ declaredValue: e.target.value })}
                                placeholder="e.g. 200000"
                              />
                            </label>
                            <label className="field">
                              Add insurance ({selectedParcel.insuranceRatePercent}% of declared value)
                              <input
                                type="checkbox"
                                checked={parcelDraft.insured}
                                onChange={(e) => changeParcel({ insured: e.target.checked })}
                              />
                            </label>
                          </>
                        ) : null}
                        {selectedParcel.handlingFee > 0 ? (
                          <label className="field">
                            Add handling ({money(selectedParcel.handlingFee, selectedParcel.currency)})
                            <input
                              type="checkbox"
                              checked={parcelDraft.addHandling}
                              onChange={(e) => changeParcel({ addHandling: e.target.checked })}
                            />
                          </label>
                        ) : null}
                      </div>

                      <div className="btn-row">
                        <button className="btn navy" type="button" disabled={quoteBusy || busy} onClick={getParcelQuote}>
                          {quoteBusy ? "Getting price…" : parcelQuote ? "Get price again" : "Get price"}
                        </button>
                        {parcelQuote ? (
                          <span className="muted">
                            Price: <strong>{money(parcelQuote.total, parcelQuote.currency)}</strong>
                          </span>
                        ) : null}
                      </div>

                      <div className="card-title" style={{ marginTop: 12 }}>Payment</div>
                      <div className="grid-2">
                        <label className="field">
                          Mobile money network
                          <select value={method} onChange={(e) => setMethod(e.target.value)}>
                            {METHODS.map((m) => (
                              <option key={m.value} value={m.value}>
                                {m.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                      <div className="muted small">
                        The price comes from the courier service. Payment comes from your agent number <strong>{me.agent.phone || "—"}</strong> (
                        {methodLabel(method)}). PayChangu sends a PIN prompt to your phone. The parcel ticket is issued after the payment is
                        confirmed.
                      </div>

                      <div className="btn-row">
                        <button
                          className="btn ghost"
                          type="button"
                          onClick={() => {
                            setSelectedParcel(null);
                            setParcelDraft(EMPTY_PARCEL);
                            setParcelQuote(null);
                          }}
                        >
                          Back to parcel services
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="grid-2">
                      {parcelServices.length === 0 && !busy ? <div className="muted">No parcel services on sale right now.</div> : null}
                      {parcelServices.map((p) => (
                        <button
                          key={p.id}
                          className="tile"
                          type="button"
                          onClick={() => {
                            setSelectedParcel(p);
                            setParcelDraft({ ...EMPTY_PARCEL, pickupType: "drop_off" });
                            setParcelQuote(null);
                          }}
                        >
                          <strong>{p.name}</strong>
                          <span>
                            {p.originCoverage.join(", ") || "Malawi"} → {p.destinationCoverage.join(", ") || "Nationwide"}
                          </span>
                          <span>
                            {p.operator?.businessName ?? "Courier"} · {p.expectedDeliveryMinDays}–{p.expectedDeliveryMaxDays} days
                          </span>
                        </button>
                      ))}
                    </div>
                  )
                ) : selectedEvent ? (
                  <div className="card">
                    <div className="card-title">{selectedEvent.title}</div>
                    <div className="muted">
                      {[selectedEvent.venue, selectedEvent.city].filter(Boolean).join(", ")} · {formatWhen(selectedEvent.startsAt)} · {selectedEvent.operator}
                    </div>
                    <div className="grid-2">
                      {selectedEvent.tickets.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          className={`tile ${selectedTicketType?.id === t.id ? "active" : ""}`}
                          disabled={t.remaining <= 0}
                          onClick={() => {
                            setSelectedTicketType(t);
                            setQuantity(1);
                          }}
                        >
                          <strong>{t.name}</strong>
                          <span>
                            {money(t.price, t.currency)} · {t.remaining > 0 ? `${t.remaining} left` : "Sold out"}
                          </span>
                        </button>
                      ))}
                    </div>

                    {selectedTicketType ? (
                      <>
                        <div className="grid-3">
                          <label className="field">
                            Quantity
                            <select value={quantity} onChange={(e) => setQuantity(Number(e.target.value))}>
                              {Array.from(
                                { length: Math.max(1, Math.min(10, selectedTicketType.remaining, selectedTicketType.maxPerPurchase ?? 10)) },
                                (_, i) => i + 1
                              ).map((n) => (
                                <option key={n} value={n}>
                                  {n}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="field">
                            Customer name
                            <input value={passengerName} onChange={(e) => setPassengerName(e.target.value)} placeholder="e.g. Mary Banda" />
                          </label>
                          <label className="field">
                            Mobile money network
                            <select value={method} onChange={(e) => setMethod(e.target.value)}>
                              {METHODS.map((m) => (
                                <option key={m.value} value={m.value}>
                                  {m.label}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>
                        <div className="muted small">
                          Payment comes from your agent number <strong>{me.agent.phone || "—"}</strong> ({methodLabel(method)}). PayChangu
                          sends a PIN prompt to your phone. The money goes to the organiser&apos;s merchant account and the ticket is issued after
                          the payment is confirmed.
                        </div>
                      </>
                    ) : (
                      <div className="muted">Pick a ticket type to continue.</div>
                    )}
                    <div className="btn-row">
                      <button
                        className="btn ghost"
                        type="button"
                        onClick={() => {
                          setSelectedEvent(null);
                          setSelectedTicketType(null);
                        }}
                      >
                        Back to events
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid-2">
                    {events.length === 0 && !busy ? <div className="muted">No events on sale right now.</div> : null}
                    {events.map((ev) => (
                      <button
                        key={ev.id}
                        className="tile"
                        type="button"
                        disabled={ev.fromPrice === null}
                        onClick={() => {
                          setSelectedEvent(ev);
                          setSelectedTicketType(null);
                          setQuantity(1);
                        }}
                      >
                        <strong>{ev.title}</strong>
                        <span>
                          {[ev.venue, ev.city].filter(Boolean).join(", ")} · {formatWhen(ev.startsAt)}
                        </span>
                        <span>
                          {ev.operator}
                          {ev.fromPrice !== null ? ` · from ${money(ev.fromPrice, ev.currency)}` : " · not on sale"}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <aside className="col-side">
                <div className="card">
                  <div className="card-title">Current sale</div>
                  {selectedSchedule && seatsInfo ? (
                    <>
                      <div className="line">
                        <span>Trip</span>
                        <strong>
                          {selectedSchedule.origin} → {selectedSchedule.destination}
                        </strong>
                      </div>
                      <div className="line">
                        <span>Seats</span>
                        <strong>{selectedSeats.length ? selectedSeats.join(", ") : "None picked"}</strong>
                      </div>
                      <div className="line">
                        <span>Fare</span>
                        <strong>{money(selectedSchedule.price, selectedSchedule.currency)} each</strong>
                      </div>
                      <div className="total">{money(busTotal, selectedSchedule.currency)}</div>
                      <button className="btn gold" type="button" disabled={busy || !selectedSeats.length || busTotal > balance} onClick={startBusSale}>
                        {busy ? "Starting payment…" : "Take payment"}
                      </button>
                      <button className="btn ghost" type="button" onClick={resetSale}>
                        Clear
                      </button>
                    </>
                  ) : selectedEvent && selectedTicketType ? (
                    <>
                      <div className="line">
                        <span>Event</span>
                        <strong>{selectedEvent.title}</strong>
                      </div>
                      <div className="line">
                        <span>Tickets</span>
                        <strong>
                          {quantity} x {selectedTicketType.name}
                        </strong>
                      </div>
                      <div className="total">{money(eventTotal, selectedTicketType.currency)}</div>
                      <button className="btn gold" type="button" disabled={busy || eventTotal > balance} onClick={startEventSale}>
                        {busy ? "Starting payment…" : "Take payment"}
                      </button>
                      <button className="btn ghost" type="button" onClick={resetSale}>
                        Clear
                      </button>
                    </>
                  ) : selectedParcel ? (
                    <>
                      <div className="line">
                        <span>Parcel service</span>
                        <strong>{selectedParcel.name}</strong>
                      </div>
                      <div className="line">
                        <span>Route</span>
                        <strong>
                          {parcelDraft.origin || "—"} → {parcelDraft.destination || "—"}
                        </strong>
                      </div>
                      <div className="line">
                        <span>Weight</span>
                        <strong>{parcelDraft.weightKg ? `${parcelDraft.weightKg} kg` : "—"}</strong>
                      </div>
                      {parcelQuote ? (
                        <>
                          <div className="line">
                            <span>Base</span>
                            <strong>{money(parcelQuote.base, parcelQuote.currency)}</strong>
                          </div>
                          {parcelQuote.weight > 0 ? (
                            <div className="line">
                              <span>Weight charge</span>
                              <strong>{money(parcelQuote.weight, parcelQuote.currency)}</strong>
                            </div>
                          ) : null}
                          {parcelQuote.distance > 0 ? (
                            <div className="line">
                              <span>Distance charge</span>
                              <strong>{money(parcelQuote.distance, parcelQuote.currency)}</strong>
                            </div>
                          ) : null}
                          {parcelQuote.pickup > 0 ? (
                            <div className="line">
                              <span>Pick-up</span>
                              <strong>{money(parcelQuote.pickup, parcelQuote.currency)}</strong>
                            </div>
                          ) : null}
                          {parcelQuote.handling > 0 ? (
                            <div className="line">
                              <span>Handling</span>
                              <strong>{money(parcelQuote.handling, parcelQuote.currency)}</strong>
                            </div>
                          ) : null}
                          {parcelQuote.insurance > 0 ? (
                            <div className="line">
                              <span>Insurance</span>
                              <strong>{money(parcelQuote.insurance, parcelQuote.currency)}</strong>
                            </div>
                          ) : null}
                        </>
                      ) : null}
                      <div className="total">
                        {parcelQuote ? money(parcelQuote.total, parcelQuote.currency) : money(0, selectedParcel.currency)}
                      </div>
                      <button
                        className="btn gold"
                        type="button"
                        disabled={busy || quoteBusy || !parcelQuote || parcelQuote.total > balance}
                        onClick={startParcelSale}
                      >
                        {busy ? "Starting payment…" : "Take payment"}
                      </button>
                      {!parcelQuote ? <div className="muted small">Get the parcel price first.</div> : null}
                      <button className="btn ghost" type="button" onClick={resetSale}>
                        Clear
                      </button>
                    </>
                  ) : (
                    <>
                      <div className="muted">Select a service to start a sale.</div>
                      <div className="total">MWK 0</div>
                      <div className="muted small">
                        Sell bus seats, event tickets or parcel tickets. Print the ticket for your customer after the payment is confirmed.
                      </div>
                    </>
                  )}
                  {currentSaleTotal > 0 ? (
                    <>
                      <div className="line">
                        <span>Paid from</span>
                        <strong>{agentPhone ? `${agentPhone} · ${methodLabel(method)}` : "No agent number"}</strong>
                      </div>
                      <div className="line">
                        <span>Your balance</span>
                        <strong>{money(balance)}</strong>
                      </div>
                      <div className="line">
                        <span>Balance after sale</span>
                        <strong>{money(balance - currentSaleTotal)}</strong>
                      </div>
                      {currentSaleTotal > balance ? (
                        <div className="banner error">Not enough balance. Ask admin to record funds for your number.</div>
                      ) : null}
                    </>
                  ) : null}
                </div>
                <div className="card">
                  <div className="card-title">Counter</div>
                  <div className="line">
                    <span>Agent</span>
                    <strong>{me.agent.name}</strong>
                  </div>
                  <div className="line">
                    <span>Counter</span>
                    <strong>{me.agent.channelName || "—"}</strong>
                  </div>
                  <div className="line">
                    <span>Location</span>
                    <strong>{[me.agent.location, me.agent.city].filter(Boolean).join(", ") || "—"}</strong>
                  </div>
                  <div className="line">
                    <span>Agent number</span>
                    <strong>{me.agent.phone || "—"}</strong>
                  </div>
                  <div className="line">
                    <span>Balance</span>
                    <strong>{money(balance)}</strong>
                  </div>
                </div>
              </aside>
            </div>
          </>
        )}
      {balancePrompt ? (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.45)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 50,
          }}
        >
          <div className="card" style={{ width: "min(420px, 92vw)" }}>
            <div className="card-title">View balance</div>
            <div className="muted small">Enter your password to view your balance for 30 seconds.</div>
            <div className="grid-2">
              <label className="field">
                Password
                <input
                  type="password"
                  value={balancePassword}
                  onChange={(e) => setBalancePassword(e.target.value)}
                  placeholder="Your password"
                  autoFocus
                />
              </label>
            </div>
            {balanceError ? <div className="banner error">{balanceError}</div> : null}
            <div className="btn-row">
              <button className="btn navy" type="button" disabled={balanceBusy} onClick={revealBalance}>
                {balanceBusy ? "Checking…" : "View"}
              </button>
              <button
                className="btn ghost"
                type="button"
                onClick={() => {
                  setBalancePrompt(false);
                  setBalancePassword("");
                  setBalanceError("");
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}

      </main>
    </div>
  );
}

function PayPanel({
  pay,
  phase,
  error,
  onCancel,
  onRetry,
}: {
  pay: { paymentId: number; label: string; amount: number; phone: string; method: string };
  phase: "waiting" | "failed";
  error: string;
  onCancel: () => void;
  onRetry: () => void;
}) {
  if (phase === "failed") {
    return (
      <div className="card" style={{ maxWidth: 520, alignSelf: "center", width: "100%" }}>
        <div className="card-title">Payment not completed</div>
        <div className="banner error">{error || "The mobile money payment did not go through."}</div>
        <div className="muted">No ticket was issued and no seat was sold. You can try again or clear the sale.</div>
        <div className="btn-row">
          <button className="btn gold" onClick={onRetry}>
            Try again
          </button>
          <button className="btn ghost" onClick={onCancel}>
            Back to sale
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="row-split">
      <div className="col-main">
        <div className="card">
          <div className="card-title">Waiting for the mobile money payment</div>
          <div className="spinner" />
          <div className="muted">
            A PIN prompt was sent to your agent number <strong>{pay.phone}</strong> ({methodLabel(pay.method)}). Approve it on your phone with
            your mobile money PIN. Never type the PIN in this app.
          </div>
          <div className="muted">
            Keep this page open. The ticket prints here as soon as PayChangu confirms the payment.
          </div>
          <div className="btn-row">
            <button className="btn ghost" onClick={onCancel}>
              Cancel sale
            </button>
          </div>
        </div>
      </div>
      <aside className="col-side">
        <div className="card">
          <div className="card-title">Current sale</div>
          <div className="line">
            <span>Item</span>
            <strong>{pay.label}</strong>
          </div>
          <div className="total">{money(pay.amount)}</div>
          <div className="badge warn" style={{ alignSelf: "flex-start" }}>
            Waiting for payment
          </div>
        </div>
      </aside>
    </div>
  );
}

function TicketPanel({
  view,
  onPrint,
  onDone,
}: {
  view: { info: TicketView; images: string[]; loading: boolean };
  onPrint: () => void;
  onDone: () => void;
}) {
  const { info, images, loading } = view;
  return (
    <div className="row-split">
      <div className="col-main" id="print-area">
        <div className="ticket-card">
          <div className="ticket-top">
            <div className="t-brand">
              Lum<span>ticket</span>
            </div>
            <span className="badge ok">Confirmed</span>
          </div>
          <div className="ticket-rule" />
          <div style={{ fontWeight: 600, fontSize: 18 }}>{info.title}</div>
          {info.detail ? <div className="muted">{info.detail}</div> : null}
          <div className="line">
            <span>{info.passengerLabel || "Passenger"}</span>
            <strong>{info.passengerName || "—"}</strong>
          </div>
          {info.kind === "parcel" && info.recipientName ? (
            <div className="line">
              <span>Recipient</span>
              <strong>{info.recipientName}</strong>
            </div>
          ) : null}
          <div className="line">
            <span>When</span>
            <strong>{formatWhen(info.scheduledFor)}</strong>
          </div>
          <div className="line">
            <span>Ticket no.</span>
            <strong>{info.tickets.map((t) => t.reference).join(", ") || info.bookingReference}</strong>
          </div>
          <div className="line">
            <span>Total paid</span>
            <strong>{money(info.amount, info.currency)}</strong>
          </div>
          <div className="ticket-images">
            {loading ? (
              <>
                <div className="spinner" />
                <div className="muted">Preparing the ticket for printing…</div>
              </>
            ) : (
              images.map((url, i) => <img key={i} src={url} alt={`Ticket ${i + 1}`} />)
            )}
          </div>
        </div>
      </div>
      <aside className="col-side no-print">
        <div className="card">
          <div className="card-title">Sale complete</div>
          <div className="banner ok">
            Payment confirmed. Hand the printed {info.kind === "parcel" ? "parcel ticket" : "ticket"} to your customer.
          </div>
          <button className="btn gold" onClick={onPrint} disabled={loading || images.length === 0}>
            Print ticket
          </button>
          <button className="btn" onClick={onDone}>
            New sale
          </button>
          <div className="muted small">
            {info.kind === "parcel"
              ? "Use the Print button, then choose your printer in the print window. The parcel ticket has a QR code with the tracking number."
              : "Use the Print button, then choose your printer in the print window. Each ticket has a QR code that is scanned at boarding or entry."}
          </div>
        </div>
      </aside>
    </div>
  );
}

function TodayPanel({
  sales,
  loading,
  onRefresh,
  onOpen,
}: {
  sales: SaleRow[];
  loading: boolean;
  onRefresh: () => void;
  onOpen: (reference: string) => void;
}) {
  const paid = sales.filter((s) => s.status !== "cancelled");
  const total = paid.reduce((sum, s) => sum + s.amount, 0);
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const today = paid.filter((s) => new Date(s.createdAt).getTime() >= startOfDay.getTime());
  const todayTotal = today.reduce((sum, s) => sum + s.amount, 0);

  return (
    <>
      <div className="grid-4">
        <div className="stat-card">
          <div className="label">Sales today</div>
          <div className="value">{today.length}</div>
        </div>
        <div className="stat-card">
          <div className="label">Collected today</div>
          <div className="value">{money(todayTotal)}</div>
        </div>
        <div className="stat-card">
          <div className="label">Recent sales</div>
          <div className="value">{paid.length}</div>
        </div>
        <div className="stat-card">
          <div className="label">Recent total</div>
          <div className="value">{money(total)}</div>
        </div>
      </div>

      <div className="table-wrap">
        <div className="btn-row" style={{ padding: "8px 4px", justifyContent: "space-between" }}>
          <strong style={{ fontSize: 15 }}>Sales</strong>
          <button className="btn ghost" onClick={onRefresh} disabled={loading}>
            {loading ? "Refreshing…" : "Refresh"}
          </button>
        </div>
        <table className="list">
          <thead>
            <tr>
              <th>Time</th>
              <th>Ticket</th>
              <th>Item</th>
              <th>Method</th>
              <th>Amount</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {sales.length === 0 ? (
              <tr>
                <td colSpan={6} className="muted">
                  No sales yet. Complete a sale in Sell to see it here.
                </td>
              </tr>
            ) : null}
            {sales.map((s) => (
              <tr key={s.id} className="clickable" onClick={() => onOpen(s.reference)}>
                <td>{new Date(s.createdAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</td>
                <td>{s.reference}</td>
                <td>
                  <strong style={{ fontWeight: 600 }}>{s.title}</strong>
                  {s.detail ? <div className="muted small">{s.detail}</div> : null}
                </td>
                <td>{s.paymentMethod ? methodLabel(s.paymentMethod) : "—"}</td>
                <td>{money(s.amount, s.currency)}</td>
                <td>
                  <span className={`badge ${s.status === "cancelled" || s.paymentStatus === "failed" ? "bad" : "ok"}`}>{s.status}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="muted small">Click a sale to view and print its ticket again.</div>
    </>
  );
}
