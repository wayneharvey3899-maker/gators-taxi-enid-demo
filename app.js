// Gator's Taxi - Enid, OK | Standalone client-side Demo Mode (no backend; data stays in this browser)
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const STORE_KEY = "gatorsTaxiDemoData_v1";
const LANDMARKS = ["Integris Bass Baptist Health Center, 600 S Monroe St, Enid, OK", "Garfield County Health Clinic, 2501 Mercer Dr, Enid, OK",
  "Vance AFB Main Gate, Enid, OK", "Enid Woodring Regional Airport, Enid, OK", "Oakwood Mall, Enid, OK", "NOC Enid, 2929 E Randolph Ave, Enid, OK", "Downtown Square, Enid, OK"];
const LABELS = ["Integris Bass Baptist", "County Health Clinic", "Vance AFB Gate", "Woodring Airport", "Oakwood Mall", "NOC Enid", "Downtown Square"];
const STATUSES = ["scheduled", "confirmed", "dispatched", "en_route", "completed", "cancelled", "no_show"];
const DONE = ["completed", "cancelled", "no_show"];
const CAPACITY = 3;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const todayChicago = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
const nowChicagoHM = () => new Intl.DateTimeFormat("en-GB", { timeZone: "America/Chicago", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
const fmt12 = t => { const [h, m] = t.split(":").map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };
const stamp = () => new Date().toLocaleString("en-US", { timeZone: "America/Chicago" });
const digits = s => String(s || "").replace(/\D/g, "");

// ---------- storage ----------
let db = null;
function seedData() {
  const d = todayChicago();
  const mk = (id, code, name, phone, pax, pick, drop, time, status, driver_id, extra = {}) => ({
    id, confirmation_code: code, rider_name: name, rider_phone: phone, passengers: pax, pickup_address: pick, dropoff_address: drop,
    ride_date: d, time_slot: time, round_trip: false, return_time_slot: "", status, driver_id, accessibility_notes: "", special_notes: "", dispatch_notes: "",
    events: [{ at: stamp(), type: "created", actor: "demo seed", details: "Fictional demo ride" }], ...extra });
  return {
    nextId: 5,
    drivers: [
      { id: 1, name: "Demo Driver A (fictional)", cab_number: "Cab 1", status: "available" },
      { id: 2, name: "Demo Driver B (fictional)", cab_number: "Cab 2", status: "on_trip" },
      { id: 3, name: "Demo Driver C (fictional)", cab_number: "Cab 3", status: "off_duty" },
    ],
    rides: [
      mk(1, "GT-4101", "Demo Rider One", "580-555-0101", 1, "412 W Maine Ave, Enid, OK", LANDMARKS[0], "09:00", "confirmed", 1),
      mk(2, "GT-4102", "Demo Rider Two", "580-555-0102", 2, "Oakwood Mall, Enid, OK", "1802 E Broadway Ave, Enid, OK", "10:30", "scheduled", null, { accessibility_notes: "Walker" }),
      mk(3, "GT-4103", "Demo Rider Three", "580-555-0103", 1, "NOC Enid, 2929 E Randolph Ave, Enid, OK", "Downtown Square, Enid, OK", "13:00", "en_route", 2, { round_trip: true, return_time_slot: "15:00" }),
      mk(4, "GT-4104", "Demo Rider Four", "580-555-0104", 3, "705 N Independence Ave, Enid, OK", "Enid Woodring Regional Airport, Enid, OK", "16:30", "completed", 1),
    ],
  };
}
function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(db)); } catch (e) {} }
function load() {
  try { const raw = localStorage.getItem(STORE_KEY); if (raw) { const p = JSON.parse(raw); if (p && Array.isArray(p.rides) && Array.isArray(p.drivers)) return p; } } catch (e) {}
  const s = seedData(); db = s; save(); return s;
}
db = load();
const rideById = id => db.rides.find(r => r.id === +id);
const driverById = id => db.drivers.find(d => d.id === +id);
function newCode() { let c; do { c = "GT-" + (1000 + Math.floor(Math.random() * 9000)); } while (db.rides.some(r => r.confirmation_code === c)); return c; }
function logEvent(r, type, actor, details) { r.events = r.events || []; r.events.push({ at: stamp(), type, actor, details }); }

// ---------- tabs ----------
$$("#tabs button").forEach(b => b.onclick = () => {
  $$("#tabs button").forEach(x => x.classList.toggle("active", x === b));
  $$(".tab").forEach(t => t.classList.toggle("active", t.id === "tab-" + b.dataset.tab));
  if (b.dataset.tab === "dispatch") loadDispatch();
  if (b.dataset.tab === "lookup") renderRecent();
  if (b.dataset.tab === "book") loadSlots();
  window.scrollTo({ top: 0, behavior: "smooth" });
});

// ---------- chips ----------
$$(".chips[data-target]").forEach(c => LANDMARKS.forEach((addr, i) => {
  const b = document.createElement("button"); b.type = "button"; b.textContent = LABELS[i];
  b.onclick = () => { $("#" + c.dataset.target).value = addr; }; c.appendChild(b);
}));

// ---------- slots ----------
function slotList(date) {
  const out = [], today = todayChicago(), now = nowChicagoHM();
  for (let h = 6; h <= 21; h++) for (const m of [0, 30]) {
    const t = String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0");
    const booked = db.rides.filter(r => r.ride_date === date && r.time_slot === t && !["cancelled", "no_show"].includes(r.status)).length;
    const past = date < today || (date === today && t <= now);
    out.push({ time_slot: t, booked, available: booked < CAPACITY, past });
  }
  return out;
}
function renderSlots(el, hidden, slots, minAfter) {
  el.innerHTML = "";
  slots.forEach(s => {
    const d = document.createElement("div");
    const tooEarly = minAfter && s.time_slot <= minAfter;
    const dis = !s.available || s.past || tooEarly;
    d.className = "slot" + (!s.available ? " full" : (s.past || tooEarly) ? " past" : "") + (hidden.value === s.time_slot ? " sel" : "");
    d.setAttribute("role", "button");
    d.innerHTML = fmt12(s.time_slot) + `<small>${!s.available ? "full" : (CAPACITY - s.booked) + " open"}</small>`;
    if (!dis) d.onclick = () => { hidden.value = s.time_slot; $$(".slot", el).forEach(x => x.classList.remove("sel")); d.classList.add("sel"); if (hidden.id === "timeSlot") loadReturnGrid(); };
    el.appendChild(d);
  });
}
let lastSlots = [];
function loadSlots() {
  const date = $("#rideDate").value; if (!date) return;
  lastSlots = slotList(date);
  $("#timeSlot").value = ""; renderSlots($("#slotGrid"), $("#timeSlot"), lastSlots); loadReturnGrid();
}
function loadReturnGrid() { if ($("#roundTrip").checked) { if ($("#retSlot").value <= $("#timeSlot").value) $("#retSlot").value = ""; renderSlots($("#retGrid"), $("#retSlot"), lastSlots, $("#timeSlot").value); } }
$("#rideDate").value = todayChicago(); $("#rideDate").min = todayChicago(); $("#rideDate").onchange = loadSlots;
$("#roundTrip").onchange = e => { $("#returnBox").hidden = !e.target.checked; $("#retSlot").value = ""; loadReturnGrid(); };

// ---------- book ----------
$("#bookForm").onsubmit = e => {
  e.preventDefault(); const f = e.target, msg = $("#bookMsg"); msg.className = "msg"; msg.textContent = "";
  const body = Object.fromEntries(new FormData(f)); body.passengers = +body.passengers || 1;
  const fail = t => { msg.className = "msg err"; msg.textContent = t; };
  if (!String(body.rider_name || "").trim()) return fail("Please enter your name.");
  if (digits(body.rider_phone).length < 7) return fail("Please enter a valid phone number.");
  if (!String(body.pickup_address || "").trim()) return fail("Please enter a pickup address (or tap a place).");
  if (!String(body.dropoff_address || "").trim()) return fail("Please enter a drop-off address (or tap a place).");
  if (!body.time_slot) return fail("Please pick a pick-up time.");
  body.round_trip = $("#roundTrip").checked;
  if (body.round_trip && !$("#retSlot").value) return fail("Please pick a return time.");
  const ride = {
    id: db.nextId++, confirmation_code: newCode(), rider_name: body.rider_name.trim(), rider_phone: body.rider_phone.trim(), passengers: body.passengers,
    pickup_address: body.pickup_address.trim(), dropoff_address: body.dropoff_address.trim(), ride_date: body.ride_date || todayChicago(), time_slot: body.time_slot,
    round_trip: body.round_trip, return_time_slot: body.round_trip ? $("#retSlot").value : "", status: "scheduled", driver_id: null,
    accessibility_notes: (body.accessibility_notes || "").trim(), special_notes: (body.special_notes || "").trim(), dispatch_notes: "",
    events: [{ at: stamp(), type: "created", actor: "rider", details: "Booked in demo" }],
  };
  db.rides.push(ride); save();
  const c = $("#confirmCard"); c.hidden = false;
  c.innerHTML = `<h2>Ride requested &#10004;</h2><div class="code">${esc(ride.confirmation_code)}</div>
    <p><b>${esc(ride.rider_name)}</b> &bull; ${esc(ride.ride_date)} at ${fmt12(ride.time_slot)} (Central)${ride.round_trip ? " &bull; return " + fmt12(ride.return_time_slot) : ""}</p>
    <p>${esc(ride.pickup_address)} &rarr; ${esc(ride.dropoff_address)}</p>
    <p class="hint">Save your code to check or cancel this ride under "Check / Cancel Ride". Demo Mode: no text, call, or email is sent.</p>`;
  f.reset(); $("#rideDate").value = todayChicago(); $("#returnBox").hidden = true; loadSlots(); c.scrollIntoView({ behavior: "smooth" });
};

// ---------- ride card ----------
function rideCard(r, dispatch) {
  const drv = r.driver_id ? driverById(r.driver_id) : null;
  const cab = drv ? `${esc(drv.cab_number)} (${esc(drv.name)})` : "not yet assigned";
  const active = !DONE.includes(r.status);
  return `<div class="ride" data-id="${r.id}"><div class="top"><div><b>${esc(r.confirmation_code)}</b> <span class="pill ${r.status}">${r.status.replace("_", " ")}</span></div>
    <div><b>${esc(r.ride_date)} ${fmt12(r.time_slot)}</b>${r.round_trip ? " &#8617; " + fmt12(r.return_time_slot) : ""}</div></div>
    <div class="meta">${esc(r.rider_name)} &bull; ${esc(r.rider_phone)} &bull; ${r.passengers} pax<br>${esc(r.pickup_address)} &rarr; ${esc(r.dropoff_address)}<br>Cab: ${cab}
    ${r.accessibility_notes ? "<br>&#9855; " + esc(r.accessibility_notes) : ""}${r.special_notes ? "<br>&#128221; " + esc(r.special_notes) : ""}${r.dispatch_notes && dispatch ? "<br>Dispatch note: " + esc(r.dispatch_notes) : ""}</div>
    ${dispatch ? "" : (active ? `<div class="acts"><button class="sm bad" data-askcancel="${r.id}">Cancel ride</button></div><div class="cancel-slot"></div>` : "")}</div>`;
}
function askCancel(btn, after) {
  const card = btn.closest(".ride"), slot = $(".cancel-slot", card) || card;
  slot.innerHTML = `<div class="cancel-confirm"><b>Cancel ride ${esc(rideById(btn.dataset.askcancel || btn.dataset.dcancel).confirmation_code)}?</b>
    <div class="acts"><button class="sm bad" data-yes>Yes, cancel it</button> <button class="sm" data-no>No, keep it</button></div></div>`;
  $("[data-no]", slot).onclick = () => { slot.innerHTML = ""; };
  $("[data-yes]", slot).onclick = () => { const r = rideById(btn.dataset.askcancel || btn.dataset.dcancel); r.status = "cancelled"; logEvent(r, "cancelled", "rider", "Cancelled by rider (self-service demo)"); save(); after(r); };
}

// ---------- lookup ----------
function renderRecent() {
  const box = $("#recentCodes"); box.innerHTML = "";
  db.rides.slice(-6).reverse().forEach(r => { const b = document.createElement("button"); b.type = "button"; b.textContent = r.confirmation_code;
    b.onclick = () => { $("#lookupQ").value = r.confirmation_code; $("#lookupForm").requestSubmit(); }; box.appendChild(b); });
}
function doLookup(note) {
  const q = $("#lookupQ").value.trim(), msg = $("#lookupMsg"), out = $("#lookupResults");
  msg.className = "msg"; msg.textContent = note || ""; out.innerHTML = "";
  if (!q) return;
  let rides;
  const codeM = q.toUpperCase().replace(/\s/g, "").match(/^(?:GT-?)?(\d{3,5})$/);
  if (/^gt/i.test(q) && codeM) rides = db.rides.filter(r => r.confirmation_code === "GT-" + codeM[1]);
  else if (digits(q).length >= 7) rides = db.rides.filter(r => digits(r.rider_phone) === digits(q) || digits(r.rider_phone).endsWith(digits(q)));
  else if (codeM) rides = db.rides.filter(r => r.confirmation_code === "GT-" + codeM[1]);
  else rides = [];
  if (!rides.length) { msg.className = "msg err"; msg.textContent = "No rides found. Check the code or phone number."; return; }
  out.innerHTML = rides.map(r => rideCard(r, false)).join("");
  $$("[data-askcancel]", out).forEach(b => b.onclick = () => askCancel(b, r => doLookup(`Ride ${r.confirmation_code} cancelled. Demo Mode: no message is sent.`)));
  if (note) { msg.className = "msg ok"; }
}
$("#lookupForm").onsubmit = e => { e.preventDefault(); doLookup(); };

// ---------- dispatch ----------
STATUSES.forEach(s => $("#fStatus").insertAdjacentHTML("beforeend", `<option value="${s}">${s.replace("_", " ")}</option>`));
$("#fDate").value = todayChicago();
const NEXT = { scheduled: ["confirmed", "Confirm"], confirmed: ["dispatched", "Dispatch"], dispatched: ["en_route", "En Route"], en_route: ["completed", "Complete"] };
function loadDispatch() {
  const t = todayChicago(), all = db.rides;
  const cnt = s => all.filter(r => r.status === s).length;
  const k = [["Today", all.filter(r => r.ride_date === t).length], ["Scheduled", cnt("scheduled")], ["Confirmed", cnt("confirmed")], ["Dispatched", cnt("dispatched")],
    ["En route", cnt("en_route")], ["Completed", cnt("completed")], ["Cancelled", cnt("cancelled")], ["All rides", all.length]];
  $("#kpis").innerHTML = k.map(([l, v]) => `<div class="kpi"><b>${v}</b><span>${l}</span></div>`).join("");
  $("#fleet").innerHTML = db.drivers.map(d => `<div class="drv"><b>${esc(d.cab_number)}</b> ${esc(d.name)}<br><span class="pill ${d.status}">${d.status.replace("_", " ")}</span><br>
    ${["available", "on_trip", "off_duty"].filter(s => s !== d.status).map(s => `<button class="sm" data-drv="${d.id}" data-st="${s}">${s.replace("_", " ")}</button>`).join(" ")}</div>`).join("");
  $$("[data-drv]").forEach(b => b.onclick = () => { driverById(b.dataset.drv).status = b.dataset.st; save(); loadDispatch(); });
  const fd = $("#fDate").value, fs = $("#fStatus").value, fq = $("#fQ").value.trim().toLowerCase();
  const rides = all.filter(r => (!fd || r.ride_date === fd) && (!fs || r.status === fs) &&
    (!fq || [r.rider_name, r.rider_phone, r.pickup_address, r.dropoff_address, r.confirmation_code].join(" ").toLowerCase().includes(fq)))
    .sort((a, b) => (a.ride_date + a.time_slot).localeCompare(b.ride_date + b.time_slot));
  const list = $("#rideList");
  if (!rides.length) { list.innerHTML = '<p class="hint">No rides match these filters.</p>'; return; }
  list.innerHTML = rides.map(r => {
    const nx = NEXT[r.status], active = !DONE.includes(r.status);
    return rideCard(r, true).replace(/<\/div>$/, `<div class="acts">
      <select data-assign="${r.id}" aria-label="Assign driver"><option value="">Unassigned</option>${db.drivers.map(d => `<option value="${d.id}" ${r.driver_id === d.id ? "selected" : ""}>${esc(d.cab_number)} ${esc(d.name)}</option>`).join("")}</select>
      ${nx ? `<button class="sm go" data-set="${r.id}" data-status="${nx[0]}">${nx[1]}</button>` : ""}
      ${active ? `<button class="sm bad" data-dcancel="${r.id}">Cancel</button><button class="sm bad" data-set="${r.id}" data-status="no_show">No Show</button>` : ""}
      <button class="sm" data-hist="${r.id}">History</button></div>
      <div class="cancel-slot"></div>
      <input class="note" data-notes="${r.id}" placeholder="Dispatch notes (saves on Enter / blur)" value="${esc(r.dispatch_notes)}">
      <div class="events" id="ev-${r.id}"></div></div>`);
  }).join("");
  $$("[data-assign]").forEach(s => s.onchange = () => { const r = rideById(s.dataset.assign); r.driver_id = s.value ? +s.value : null; logEvent(r, "assigned", "dispatcher", r.driver_id ? "Assigned " + driverById(r.driver_id).cab_number : "Unassigned"); save(); loadDispatch(); });
  $$("#rideList [data-set]").forEach(b => b.onclick = () => { const r = rideById(b.dataset.set); logEvent(r, "status", "dispatcher", r.status + " -> " + b.dataset.status); r.status = b.dataset.status; save(); loadDispatch(); });
  $$("#rideList [data-dcancel]").forEach(b => b.onclick = () => askCancel(b, () => loadDispatch()));
  $$("[data-notes]").forEach(i => i.onchange = () => { const r = rideById(i.dataset.notes); r.dispatch_notes = i.value; logEvent(r, "note", "dispatcher", "Dispatch note updated"); save(); });
  $$("[data-hist]").forEach(b => b.onclick = () => {
    const el = $("#ev-" + b.dataset.hist); if (el.classList.toggle("open")) {
      const r = rideById(b.dataset.hist);
      el.innerHTML = (r.events || []).map(e => `${esc(e.at)} &bull; <b>${esc(e.type)}</b> by ${esc(e.actor)}: ${esc(e.details)}`).join("<br>") || "No history.";
    }
  });
}
$("#fRefresh").onclick = loadDispatch; $("#fAll").onclick = () => { $("#fDate").value = ""; loadDispatch(); };
["fDate", "fStatus"].forEach(i => $("#" + i).onchange = loadDispatch); $("#fQ").oninput = (() => { let t; return () => { clearTimeout(t); t = setTimeout(loadDispatch, 300); }; })();
$("#resetDemo").onclick = () => {
  if (!confirm("Reset demo data back to the 4 sample rides and 3 sample drivers?")) return;
  db = seedData(); save(); $("#fDate").value = todayChicago(); $("#fStatus").value = ""; $("#fQ").value = "";
  loadDispatch(); loadSlots(); const m = $("#dispatchMsg"); m.className = "msg ok"; m.textContent = "Demo data reset.";
};
loadSlots();

// ---------- Senior / Jitterbug Mode toggle (remembered on this device) ----------
(function () {
  const btn = $("#seniorToggle"); if (!btn) return;
  const apply = on => {
    document.body.classList.toggle("senior-mode", on);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    btn.innerHTML = "&#128083; Senior / Jitterbug Mode: " + (on ? "ON" : "OFF");
  };
  let on = false; try { on = localStorage.getItem("gatorsSeniorMode") === "1"; } catch (e) {}
  apply(on);
  btn.onclick = () => { on = !on; apply(on); try { localStorage.setItem("gatorsSeniorMode", on ? "1" : "0"); } catch (e) {} };
})();
