import { useMemo, useState } from "react";
import {
  CalendarDays, Clock3, Dumbbell, LayoutDashboard, Plus, Settings,
  Users, X, Check, Ban, ChevronLeft, ChevronRight, Mail, ShieldCheck
} from "lucide-react";

const pad = (n) => String(n).padStart(2, "0");
const dateKey = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const today = new Date();
today.setHours(0, 0, 0, 0);

const initialSlots = Array.from({ length: 5 }, (_, dayIndex) =>
  ["08:00", "09:00", "10:00", "14:00", "15:00", "16:00"].map((time, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() + dayIndex + 1);
    const booked = (dayIndex === 0 && index === 1) || (dayIndex === 2 && index === 4);
    return {
      id: `${dateKey(date)}-${time}`,
      date: dateKey(date),
      time,
      status: booked ? "booked" : "available",
      client: booked ? "Example client" : null
    };
  })
).flat();

function App() {
  const [view, setView] = useState("booking");
  const [slots, setSlots] = useState(initialSlots);
  const [selectedDate, setSelectedDate] = useState(dateKey(new Date(today.getTime() + 86400000)));
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [notice, setNotice] = useState("");
  const [form, setForm] = useState({ name: "", email: "", phone: "", goal: "", notes: "" });
  const [newDate, setNewDate] = useState(dateKey(new Date(today.getTime() + 86400000)));
  const [newTime, setNewTime] = useState("08:00");

  const dates = useMemo(() => Array.from({ length: 14 }, (_, i) => {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    return d;
  }), []);

  const daySlots = slots.filter((slot) => slot.date === selectedDate).sort((a, b) => a.time.localeCompare(b.time));
  const availableCount = slots.filter((slot) => slot.status === "available").length;
  const bookedCount = slots.filter((slot) => slot.status === "booked").length;

  function updateForm(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function bookSlot(event) {
    event.preventDefault();
    if (!selectedSlot) return;
    setSlots((current) => current.map((slot) =>
      slot.id === selectedSlot.id ? { ...slot, status: "booked", client: form.name } : slot
    ));
    setNotice("Your booking request has been recorded in this prototype. Email and calendar delivery will be connected in the next stage.");
    setSelectedSlot(null);
    setForm({ name: "", email: "", phone: "", goal: "", notes: "" });
  }

  function addSlot(event) {
    event.preventDefault();
    const id = `${newDate}-${newTime}`;
    if (slots.some((slot) => slot.id === id)) {
      setNotice("A slot already exists at that date and time.");
      return;
    }
    setSlots((current) => [...current, { id, date: newDate, time: newTime, status: "available", client: null }]);
    setNotice("Availability slot added.");
  }

  function changeSlotStatus(id, status) {
    setSlots((current) => current.map((slot) => slot.id === id
      ? { ...slot, status, client: status === "available" ? null : slot.client }
      : slot
    ));
  }

  function shiftWeek(amount) {
    const current = new Date(selectedDate + "T12:00:00");
    current.setDate(current.getDate() + amount * 7);
    setSelectedDate(dateKey(current));
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><div className="brand-mark"><Dumbbell size={21} /></div><div><strong>TRAINER</strong><span>BOOKING PORTAL</span></div></div>
        <div className="nav-label">WORKSPACE</div>
        <button className={`nav-item ${view === "booking" ? "active" : ""}`} onClick={() => setView("booking")}><CalendarDays size={18} /> Booking page</button>
        <button className={`nav-item ${view === "dashboard" ? "active" : ""}`} onClick={() => setView("dashboard")}><LayoutDashboard size={18} /> Trainer dashboard</button>
        <div className="sidebar-bottom"><div className="secure-note"><ShieldCheck size={17} /><span>Private trainer workspace</span></div><div className="profile"><div className="avatar">PT</div><div><strong>Trainer account</strong><small>Administrator</small></div><Settings size={17} /></div></div>
      </aside>

      <main className="main-content">
        <header className="topbar"><div className="breadcrumb">Workspace <span>/</span> {view === "booking" ? "Booking page" : "Dashboard"}</div><div className="topbar-right"><span className="timezone">Africa/Johannesburg (SAST)</span><div className="avatar small">PT</div></div></header>
        {notice && <div className="notice"><Check size={17} />{notice}<button onClick={() => setNotice("")} aria-label="Dismiss"><X size={16} /></button></div>}

        {view === "booking" ? (
          <>
            <section className="page-heading"><div><div className="eyebrow">PERSONAL TRAINING</div><h1>Book a session</h1><p>Choose an available time that works for you.</p></div><div className="heading-chip"><span className="live-dot" /> Booking availability</div></section>
            <div className="booking-layout">
              <section className="panel calendar-panel">
                <div className="panel-heading"><div><h2><CalendarDays size={19} /> Select a date</h2><p>Only available times can be selected.</p></div><div className="date-arrows"><button onClick={() => shiftWeek(-1)} aria-label="Previous week"><ChevronLeft size={18} /></button><button onClick={() => shiftWeek(1)} aria-label="Next week"><ChevronRight size={18} /></button></div></div>
                <div className="date-strip">{dates.map((date) => {
                  const key = dateKey(date);
                  return <button key={key} className={`date-cell ${selectedDate === key ? "selected" : ""}`} onClick={() => { setSelectedDate(key); setSelectedSlot(null); }}>
                    <span>{date.toLocaleDateString("en-ZA", { weekday: "short" })}</span><strong>{date.getDate()}</strong><small>{date.toLocaleDateString("en-ZA", { month: "short" })}</small>
                  </button>;
                })}</div>
                <div className="slot-heading"><div><h3>Available times</h3><p>{new Date(selectedDate + "T12:00:00").toLocaleDateString("en-ZA", { weekday: "long", day: "numeric", month: "long" })}</p></div><div className="legend"><span><i className="dot available-dot" /> Available</span><span><i className="dot booked-dot" /> Booked</span></div></div>
                {daySlots.length ? <div className="slot-grid">{daySlots.map((slot) => <button key={slot.id} disabled={slot.status !== "available"} className={`slot ${slot.status} ${selectedSlot?.id === slot.id ? "chosen" : ""}`} onClick={() => setSelectedSlot(slot)}><Clock3 size={15} />{slot.time}{slot.status === "booked" && <span>Booked</span>}</button>)}</div> : <div className="empty-state">No sessions have been published for this date.</div>}
                <div className="privacy-foot"><ShieldCheck size={16} /> Other clients' names and booking details are never displayed.</div>
              </section>
              <section className="panel form-panel">
                <div className="panel-heading"><div><h2><Users size={19} /> Your details</h2><p>Complete the form to request your session.</p></div></div>
                {selectedSlot ? <form className="booking-form" onSubmit={bookSlot}>
                  <div className="selected-summary"><div><small>SELECTED SESSION</small><strong>{new Date(selectedSlot.date + "T12:00:00").toLocaleDateString("en-ZA", { weekday: "short", day: "numeric", month: "short" })}</strong></div><strong>{selectedSlot.time}</strong></div>
                  <label>Full name<input required value={form.name} onChange={(e) => updateForm("name", e.target.value)} placeholder="Your full name" /></label>
                  <label>Email address<input required type="email" value={form.email} onChange={(e) => updateForm("email", e.target.value)} placeholder="you@example.com" /></label>
                  <label>Phone number<input required type="tel" value={form.phone} onChange={(e) => updateForm("phone", e.target.value)} placeholder="+27 ..." /></label>
                  <label>Training goal<select required value={form.goal} onChange={(e) => updateForm("goal", e.target.value)}><option value="">Select your goal</option><option>Strength and conditioning</option><option>Weight management</option><option>General fitness</option><option>Sport performance</option><option>Other</option></select></label>
                  <label>Additional notes <span className="optional">(optional)</span><textarea rows="3" value={form.notes} onChange={(e) => updateForm("notes", e.target.value)} placeholder="Anything the trainer should know?" /></label>
                  <button className="primary-button" type="submit">Request booking <ChevronRight size={17} /></button>
                  <p className="form-disclaimer">Your details are shared only with the trainer for this booking.</p>
                </form> : <div className="form-placeholder"><div className="placeholder-icon"><CalendarDays size={25} /></div><strong>Select an available time</strong><p>Choose one of the green time slots to enter your details and continue.</p></div>}
              </section>
            </div>
          </>
        ) : (
          <>
            <section className="page-heading"><div><div className="eyebrow">MANAGEMENT</div><h1>Trainer dashboard</h1><p>Manage your availability and keep track of sessions.</p></div><div className="heading-chip"><ShieldCheck size={16} /> Private view</div></section>
            <div className="stats-grid"><div className="stat-card"><span>Available slots</span><strong>{availableCount}</strong><small>Open for booking</small></div><div className="stat-card"><span>Booked sessions</span><strong>{bookedCount}</strong><small>Currently reserved</small></div><div className="stat-card"><span>Total scheduled slots</span><strong>{slots.length}</strong><small>Across all dates</small></div></div>
            <section className="panel add-panel"><div className="panel-heading"><div><h2><Plus size={19} /> Add availability</h2><p>Publish a new appointment time for clients.</p></div></div><form className="add-slot-form" onSubmit={addSlot}><label>Date<input type="date" min={dateKey(today)} value={newDate} onChange={(e) => setNewDate(e.target.value)} required /></label><label>Start time<input type="time" value={newTime} onChange={(e) => setNewTime(e.target.value)} required /></label><button className="primary-button" type="submit"><Plus size={17} /> Add slot</button></form></section>
            <section className="panel schedule-panel"><div className="panel-heading"><div><h2><Clock3 size={19} /> Scheduled slots</h2><p>Manage published and reserved appointment times.</p></div></div>
              <div className="table-wrap"><table><thead><tr><th>DATE</th><th>TIME</th><th>STATUS</th><th>CLIENT</th><th>ACTION</th></tr></thead><tbody>{[...slots].sort((a,b) => (a.date + a.time).localeCompare(b.date + b.time)).map((slot) => <tr key={slot.id}><td>{new Date(slot.date + "T12:00:00").toLocaleDateString("en-ZA", { day: "numeric", month: "short", year: "numeric" })}</td><td>{slot.time}</td><td><span className={`status-pill ${slot.status}`}>{slot.status}</span></td><td>{slot.status === "booked" ? slot.client || "Client details (private)" : "—"}</td><td>{slot.status === "available" ? <button className="table-action" onClick={() => changeSlotStatus(slot.id, "blocked")}><Ban size={15} /> Block</button> : <button className="table-action" onClick={() => changeSlotStatus(slot.id, "available")}><Check size={15} /> Reopen</button>}</td></tr>)}</tbody></table></div>
            </section>
            <div className="integration-note"><Mail size={18} /><div><strong>Notifications and calendar sync are not connected yet</strong><p>This is the first-stage interface. We will connect secure booking storage, email notifications and the trainer's private Google Calendar after the backend is configured.</p></div></div>
          </>
        )}
        <footer className="footer">TRAINER BOOKING <span>·</span> Prototype v0.1 <span>·</span> All times in South African Standard Time</footer>
      </main>
    </div>
  );
}

export default App;