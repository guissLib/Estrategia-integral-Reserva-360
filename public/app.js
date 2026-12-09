const roomList = document.querySelector("#room-list");
const roomSelect = document.querySelector("#roomId");
const message = document.querySelector("#message");
const bookingList = document.querySelector("#booking-list");

async function request(url, options) {
  const response = await fetch(url, options);
  const body = await response.json();
  if (!response.ok) throw new Error(body.error?.message || "Ocurrió un error");
  return body;
}
async function loadRooms() {
  const result = await request("/api/inventory/rooms");
  roomList.innerHTML = "";
  roomSelect.innerHTML = '<option value="">Selecciona una habitación</option>';
  result.data.forEach(room => {
    const card = document.createElement("article");
    card.className = "room";
    card.innerHTML = `<h3>${room.name}</h3><p>${room.id} · ${room.type} · Capacidad ${room.capacity}</p><div class="price">$${room.pricePerNight} <small>/ noche</small></div><span class="pill ${room.available ? "" : "off"}">${room.available ? "Disponible" : "No disponible"}</span>`;
    roomList.appendChild(card);
    if (room.available) {
      const option = document.createElement("option");
      option.value = room.id; option.textContent = `${room.id} – ${room.name}`;
      roomSelect.appendChild(option);
    }
  });
}
async function loadBookings() {
  const result = await request("/api/bookings/bookings");
  bookingList.innerHTML = result.data.length ? result.data.map(b =>
    `<div class="booking-row"><strong>${b.id}</strong> · ${b.customerName} · ${b.roomId} · ${b.nights} noches · ${b.status}</div>`
  ).join("") : "Todavía no hay reservas.";
}
async function init() {
  try {
    await request("/api/health");
    await loadRooms(); await loadBookings();
    document.querySelector("#system-status").textContent = "Servicios operativos";
  } catch (error) {
    document.querySelector("#system-status").textContent = "Servicio no disponible";
    message.textContent = error.message;
  }
}
document.querySelector("#booking-form").addEventListener("submit", async event => {
  event.preventDefault();
  message.textContent = "Procesando reserva…";
  const payload = {
    customerName: document.querySelector("#customerName").value,
    roomId: roomSelect.value,
    nights: Number(document.querySelector("#nights").value)
  };
  try {
    const result = await request("/api/bookings/bookings", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload)
    });
    message.textContent = `Reserva ${result.data.id} confirmada correctamente.`;
    event.target.reset();
    document.querySelector("#nights").value = 2;
    await loadRooms(); await loadBookings();
  } catch (error) { message.textContent = error.message; }
});
init();
