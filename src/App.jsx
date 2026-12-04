import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarDays, Clock3, Dumbbell, LayoutDashboard, Plus, Users, X, Check,
  Ban, ChevronLeft, ChevronRight, Mail, ShieldCheck, LogOut, RefreshCw
} from "lucide-react";
import { supabase, supabaseConfigured } from "./lib/supabase.js";

const pad = (n) => String(n).padStart(2, "0");
const dateKey = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const today = new Date();
today.setHours(0, 0, 0, 0);
const plusOneHour = (time) => {
  const [h, m] = time.split(":").map(Number);
  return `${pad((h + 1) % 24)}:${pad(m)}`;
};
const formatDate = (value, options = { weekday: "short", day: "numeric", month: "short" }) =>
  new Date(`${value}T12:00:00`).toLocaleDateString("en-ZA", options);

function App() {
  const [view, setView] = useState("booking");
  const [session, setSession] = useState(null);
  const [slots, setSlots] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [selectedDate, setSelectedDate] = useState(dateKey(new Date(today.getTime() + 86400000)));
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [login, setLogin] = useState({ email: "", password: "" });
  const [form, setForm] = useState({ name: "", email: "", phone: "", goal: "", notes: "" });
  const [newDate, setNewDate] = useState(dateKey(new Date(today.getTime() + 86400000)));
  const [newTime, setNewTime] = useState("08:00");

  const dates = useMemo(() => Array.from({ length: 14 }, (_, i) => {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    return d;
  }), []);
  const daySlots = slots.filter((slot) => slot.slot_date === selectedDate).sort((a, b) => a.start_time.localeCompare(b.start_time));
  const availableCount = slots.filter((slot) => slot.status === "available").length;
  const bookedCount = slots.filter((slot) => slot.status === "booked").length;

  const loadSlots = useCallback(async () => {
    if (!supabase) return;
    const from = dateKey(today);
    const until = dateKey(new Date(today.getTime() + 60 * 86400000));
    const { data, error: queryError } = await supabase
      .from("availability_slots")
      .select("id, trainer_id, slot_date, start_time, end_time, status")
      .gte("slot_date", from)
      .lte("slot_date", until)
      .order("slot_date")
      .order("start_time");
    if (queryError) throw queryError;
    setSlots(data || []);
  }, []);

  const loadBookings = useCallback(async () => {
    if (!supabase || !session?.user?.id) return;
    const { data, error: queryError } = await supabase
      .from("bookings")
      .select("id, slot_id, client_name, client_email, client_phone, training_goal, client_notes, status, created_at, availability_slots(slot_date,start_time,end_time)")
      .eq("trainer_id", session.user.id)
      .order("created_at", { ascending: false });
    if (queryError) throw queryError;
    setBookings(data || []);
  }, [session]);

  const refresh = useCallback(async () => {
    if (!supabaseConfigured) return;
    setLoading(true);
    setError("");
    try {
      await loadSlots();
      if (session) await loadBookings();
    } catch (e) {
      setError(e.message || "Could not load booking data.");
    } finally {
      setLoading(false);
    }
  }, [loadSlots, loadBookings, session]);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (!nextSession) {
        setBookings([]);
        if (view === "dashboard") setView("booking");
      }
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  function updateForm(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function submitBooking(event) {
    event.preventDefault();
    if (!selectedSlot || !supabase) return;
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const { error: rpcError } = await supabase.rpc("create_public_booking", {
        p_slot_id: selectedSlot.id,
        p_client_name: form.name,
        p_client_email: form.email,
        p_client_phone: form.phone,
        p_training_goal: form.goal,
        p_client_notes: form.notes || null
      });
      if (rpcError) throw rpcError;
      setSelectedSlot(null);
      setForm({ name: "", email: "", phone: "", goal: "", notes: "" });
      setNotice("Your session is booked. The trainer will receive your details once notifications are enabled.");
      await loadSlots();
    } catch (e) {
      setError(e.message || "We could not complete the booking. Please try another time.");
      await loadSlots();
    } finally {
      setLoading(false);
    }
  }

  async function signIn(event) {
    event.preventDefault();
    if (!supabase) return;
    setAuthLoading(true);
    setError("");
    try {
      const { error: authError } = await supabase.auth.signInWithPassword(login);
      if (authError) throw authError;
      setView("dashboard");
      setNotice("Signed in successfully.");
    } catch (e) {
      setError(e.message || "Sign-in failed.");
    } finally {
      setAuthLoading(false);
    }
  }

  async function signOut() {
    await supabase.auth.signOut();
    setView("booking");
    setNotice("You have been signed out.");
  }

  async function addSlot(event) {
    event.preventDefault();
    if (!session?.user?.id || !supabase) return;
    setLoading(true);
    setError("");
    try {
      const { error: insertError } = await supabase.from("availability_slots").insert({
        trainer_id: session.user.id,
        slot_date: newDate,
        start_time: newTime,
        end_time: plusOneHour(newTime),
        status: "available"
      });
      if (insertError) throw insertError;
      setNotice("Availability slot published.");
      await loadSlots();
    } catch (e) {
      setError(e.message || "Could not add this slot.");
    } finally {
      setLoading(false);
    }
  }

  async function changeSlotStatus(slot, status) {
    if (!supabase) return;
    setLoading(true);
    setError("");
    try {
      if (slot.status === "booked") {
        const booking = bookings.find((item) => item.slot_id === slot.id && item.status === "confirmed");
        if (booking) {
          const { error: bookingError } = await supabase.from("bookings").update({ status: "cancelled" }).eq("id", booking.id);
          if (bookingError) throw bookingError;
        }
      }
      const { error: slotError } = await supabase.from("availability_slots").update({ status }).eq("id", slot.id);
      if (slotError) throw slotError;
      setNotice(status === "blocked" ? "Slot blocked." : "Slot reopened.");
      await refresh();
    } catch (e) {
      setError(e.message || "Could not update this slot.");
    } finally {
      setLoading(false);
    }
  }

  function shiftWeek(amount) {
    const current = new Date(selectedDate + "T12:00:00");
    current.setDate(current.getDate() + amount * 7);
    setSelectedDate(dateKey(current));
    setSelectedSlot(null);
  }

  if (!supabaseConfigured) {
    return <div className="setup-screen"><div className="setup-card"><div className="brand-mark"><Dumbbell size={22} /></div><h1>Connect your booking system</h1><p>The Supabase connection has not been configured in this deployment yet.</p><p>Add your project URL and publishable key to the local <code>.env.local</code> file, then restart the development server.</p><p className="setup-code">VITE_SUPABASE_URL<br/>VITE_SUPABASE_PUBLISHABLE_KEY</p></div></div>;
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><div className="brand-mark"><Dumbbell size={21} /></div><div><strong>TRAINER</strong><span>BOOKING PORTAL</span></div></div>
        <div className="nav-label">WORKSPACE</div>
        <button className={`nav-item ${view === "booking" ? "active" : ""}`} onClick={() => setView("booking")}><CalendarDays size={18} /> Booking page</button>
        <button className={`nav-item ${view === "dashboard" ? "active" : ""}`} onClick={() => { setView("dashboard"); setError(""); }}><LayoutDashboard size={18} /> Trainer dashboard</button>
        <div className="sidebar-bottom"><div className="secure-note"><ShieldCheck size={17} /><span>Private trainer workspace</span></div><div className="profile"><div className="avatar">PT</div><div><strong>{session ? "Trainer account" : "Guest visitor"}</strong><small>{session ? session.user.email : "Public booking"}</small></div>{session && <button className="icon-button" onClick={signOut} title="Sign out"><LogOut size={16}/></button>}</div></div>
      </aside>

      <main className="main-content">
        <header className="topbar"><div className="breadcrumb">Workspace <span>/</span> {view === "booking" ? "Booking page" : "Dashboard"}</div><div className="topbar-right"><span className="timezone">Africa/Johannesburg (SAST)</span><button className="icon-button" onClick={refresh} title="Refresh"><RefreshCw size={16}/></button><div className="avatar small">PT</div></div></header>
        {notice && <div className="notice"><Check size={17} />{notice}<button onClick={() => setNotice("")} aria-label="Dismiss"><X size={16} /></button></div>}
        {error && <div className="error-banner">{error}<button onClick={() => setError("")} aria-label="Dismiss"><X size={16}/></button></div>}

        {view === "booking" ? (
          <>
            <section className="page-heading"><div><div className="eyebrow">PERSONAL TRAINING</div><h1>Book a session</h1><p>Choose an available time that works for you.</p></div><div className="heading-chip"><span className="live-dot" /> Live availability</div></section>
            <div className="booking-layout">
              <section className="panel calendar-panel">
                <div className="panel-heading"><div><h2><CalendarDays size={19} /> Select a date</h2><p>Only available times can be selected.</p></div><div className="date-arrows"><button onClick={() => shiftWeek(-1)} aria-label="Previous week"><ChevronLeft size={18} /></button><button onClick={() => shiftWeek(1)} aria-label="Next week"><ChevronRight size={18} /></button></div></div>
                <div className="date-strip">{dates.map((date) => { const key = dateKey(date); return <button key={key} className={`date-cell ${selectedDate === key ? "selected" : ""}`} onClick={() => { setSelectedDate(key); setSelectedSlot(null); }}><span>{date.toLocaleDateString("en-ZA", { weekday: "short" })}</span><strong>{date.getDate()}</strong><small>{date.toLocaleDateString("en-ZA", { month: "short" })}</small></button>; })}</div>
                <div className="slot-heading"><div><h3>Available times</h3><p>{formatDate(selectedDate, { weekday: "long", day: "numeric", month: "long" })}</p></div><div className="legend"><span><i className="dot available-dot" /> Available</span><span><i className="dot booked-dot" /> Unavailable</span></div></div>
                {daySlots.length ? <div className="slot-grid">{daySlots.map((slot) => <button key={slot.id} disabled={slot.status !== "available" || loading} className={`slot ${slot.status} ${selectedSlot?.id === slot.id ? "chosen" : ""}`} onClick={() => setSelectedSlot(slot)}><Clock3 size={15}/>{slot.start_time.slice(0,5)}{slot.status !== "available" && <span>Unavailable</span>}</button>)}</div> : <div className="empty-state">{loading ? "Loading availability…" : "No sessions have been published for this date."}</div>}
                <div className="privacy-foot"><ShieldCheck size={16}/> Other clients' names and booking details are never displayed.</div>
              </section>
              <section className="panel form-panel">
                <div className="panel-heading"><div><h2><Users size={19}/> Your details</h2><p>Complete the form to book your session.</p></div></div>
                {selectedSlot ? <form className="booking-form" onSubmit={submitBooking}>
                  <div className="selected-summary"><div><small>SELECTED SESSION</small><strong>{formatDate(selectedSlot.slot_date)}</strong></div><strong>{selectedSlot.start_time.slice(0,5)}</strong></div>
                  <label>Full name<input required minLength="2" maxLength="120" value={form.name} onChange={(e)=>updateForm("name",e.target.value)} placeholder="Your full name"/></label>
                  <label>Email address<input required type="email" maxLength="254" value={form.email} onChange={(e)=>updateForm("email",e.target.value)} placeholder="you@example.com"/></label>
                  <label>Phone number<input required type="tel" minLength="5" maxLength="40" value={form.phone} onChange={(e)=>updateForm("phone",e.target.value)} placeholder="+27 …"/></label>
                  <label>Training goal<select required value={form.goal} onChange={(e)=>updateForm("goal",e.target.value)}><option value="">Select your goal</option><option>Strength and conditioning</option><option>Weight management</option><option>General fitness</option><option>Sport performance</option><option>Other</option></select></label>
                  <label>Additional notes <span className="optional">(optional)</span><textarea rows="3" maxLength="2000" value={form.notes} onChange={(e)=>updateForm("notes",e.target.value)} placeholder="Anything the trainer should know?"/></label>
                  <button className="primary-button" type="submit" disabled={loading}>{loading ? "Booking…" : "Confirm booking"} <ChevronRight size={17}/></button>
                  <p className="form-disclaimer">Your contact details are visible only to the trainer.</p>
                </form> : <div className="form-placeholder"><div className="placeholder-icon"><CalendarDays size={25}/></div><strong>Select an available time</strong><p>Choose one of the green time slots to enter your details and continue.</p></div>}
              </section>
            </div>
          </>
        ) : (
          <>
            <section className="page-heading"><div><div className="eyebrow">MANAGEMENT</div><h1>Trainer dashboard</h1><p>Manage availability and view your appointments.</p></div><div className="heading-chip"><ShieldCheck size={16}/> Private view</div></section>
            {!session ? <section className="panel login-panel"><div className="panel-heading"><div><h2><ShieldCheck size={19}/> Trainer sign-in</h2><p>Sign in with the trainer account created in Supabase Authentication.</p></div></div><form className="booking-form" onSubmit={signIn}><label>Email address<input type="email" required autoComplete="username" value={login.email} onChange={(e)=>setLogin({...login,email:e.target.value})}/></label><label>Password<input type="password" required autoComplete="current-password" value={login.password} onChange={(e)=>setLogin({...login,password:e.target.value})}/></label><button className="primary-button" disabled={authLoading}>{authLoading ? "Signing in…" : "Sign in"} <ChevronRight size={17}/></button><p className="form-disclaimer">Trainer access is restricted to an account created by the project owner.</p></form></section> : <>
              <div className="stats-grid"><div className="stat-card"><span>Available slots</span><strong>{availableCount}</strong><small>Open for booking</small></div><div className="stat-card"><span>Booked sessions</span><strong>{bookedCount}</strong><small>Currently reserved</small></div><div className="stat-card"><span>Bookings received</span><strong>{bookings.filter(b=>b.status==="confirmed").length}</strong><small>Confirmed appointments</small></div></div>
              <section className="panel add-panel"><div className="panel-heading"><div><h2><Plus size={19}/> Add availability</h2><p>Each new slot is one hour long.</p></div></div><form className="add-slot-form" onSubmit={addSlot}><label>Date<input type="date" min={dateKey(today)} value={newDate} onChange={(e)=>setNewDate(e.target.value)} required/></label><label>Start time<input type="time" value={newTime} onChange={(e)=>setNewTime(e.target.value)} required/></label><button className="primary-button" type="submit" disabled={loading}><Plus size={17}/> Add slot</button></form></section>
              <section className="panel schedule-panel"><div className="panel-heading"><div><h2><Clock3 size={19}/> Scheduled slots</h2><p>Manage published and reserved appointment times.</p></div></div><div className="table-wrap"><table><thead><tr><th>DATE</th><th>TIME</th><th>STATUS</th><th>CLIENT</th><th>ACTION</th></tr></thead><tbody>{[...slots].sort((a,b)=>(a.slot_date+a.start_time).localeCompare(b.slot_date+b.start_time)).map(slot=>{const booking=bookings.find(b=>b.slot_id===slot.id && b.status==="confirmed");return <tr key={slot.id}><td>{formatDate(slot.slot_date,{day:"numeric",month:"short",year:"numeric"})}</td><td>{slot.start_time.slice(0,5)}–{slot.end_time.slice(0,5)}</td><td><span className={`status-pill ${slot.status}`}>{slot.status}</span></td><td>{booking ? <span className="client-private">{booking.client_name}<small>{booking.client_email} · {booking.client_phone}</small></span> : "—"}</td><td>{slot.status==="booked" ? <button className="table-action" onClick={()=>changeSlotStatus(slot,"available")}><Check size={15}/> Cancel booking</button> : <button className="table-action" onClick={()=>changeSlotStatus(slot,slot.status==="blocked"?"available":"blocked")}><Ban size={15}/> {slot.status==="blocked"?"Reopen":"Block"}</button>}</td></tr>;})}</tbody></table>{!slots.length && <div className="empty-state">No availability has been created yet.</div>}</div></section>
              <section className="panel schedule-panel"><div className="panel-heading"><div><h2><Users size={19}/> Recent bookings</h2><p>Client information is visible only in this authenticated dashboard.</p></div></div><div className="table-wrap"><table><thead><tr><th>CLIENT</th><th>SESSION</th><th>GOAL</th><th>STATUS</th></tr></thead><tbody>{bookings.map(b=><tr key={b.id}><td>{b.client_name}<small className="table-sub">{b.client_email} · {b.client_phone}</small></td><td>{b.availability_slots ? `${formatDate(b.availability_slots.slot_date)} · ${b.availability_slots.start_time.slice(0,5)}` : "—"}</td><td>{b.training_goal}</td><td><span className={`status-pill ${b.status==="confirmed"?"booked":"blocked"}`}>{b.status}</span></td></tr>)}</tbody></table>{!bookings.length && <div className="empty-state">No bookings received yet.</div>}</div></section>
              <div className="integration-note"><Mail size={18}/><div><strong>Email notifications and Google Calendar are the next integration stage</strong><p>Bookings are now stored in Supabase. We will add server-side email delivery and private trainer calendar sync after verifying the booking flow.</p></div></div>
            </>}
          </>
        )}
        <footer className="footer">TRAINER BOOKING <span>·</span> Connected to Supabase <span>·</span> Africa/Johannesburg</footer>
      </main>
    </div>
  );
}

export default App;
