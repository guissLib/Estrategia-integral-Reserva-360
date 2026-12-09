const { test: base, expect } = require('@playwright/test');
const { startStack } = require('../support/services.cjs');
const { ReservasPage, bookingsPath } = require('./pages/ReservasPage.cjs');

// Fixture de caso, no de worker. page y request reciben el mismo Gateway.
const test = base.extend({
  baseURL: async ({}, use) => {
    const stack = await startStack();
    try { await use(stack.gateway.url); }
    finally { await stack.stop(); }
  },
  reservas: async ({ page }, use) => { await use(new ReservasPage(page)); },
});

const solicitud = { customerName: 'Ana Pérez', roomId: 'R101', nights: 2 };

async function verificarConfirmacion(reservas, response, testInfo) {
  expect(response.status()).toBe(201);
  const { data } = await response.json();
  expect(data).toMatchObject({ ...solicitud, id: expect.stringMatching(/\S/), status: 'CONFIRMED' });
  await testInfo.attach('reserva-confirmada.json', {
    contentType: 'application/json', body: JSON.stringify({ http: response.status(), ...data }),
  });
  await expect(reservas.mensaje).toBeVisible();
  await expect(reservas.mensaje).toHaveText(`Reserva ${data.id} confirmada correctamente.`);
  return data.id;
}

test('U1 — Muestra R101 y R102 como disponibles', async ({ reservas }) => {
  await reservas.abrir();
  await expect(reservas.titulo).toBeVisible();
  for (const id of ['R101', 'R102']) {
    await expect(reservas.estadoHabitacion(id, 'Disponible')).toBeVisible();
    await expect(reservas.opcionHabitacion(id)).toBeEnabled();
  }
});

test('U2 — R103 se muestra ocupada y no puede seleccionarse', async ({ reservas }) => {
  await reservas.abrir();
  await expect(reservas.estadoHabitacion('R103', 'No disponible')).toBeVisible();
  await expect(reservas.opcionHabitacion('R101')).toBeEnabled();
  await expect(reservas.opcionHabitacion('R103')).toHaveCount(0);
  await expect(reservas.opcionPorValor('R103')).toHaveCount(0);
});

test('U3 — La confirmación muestra el ID de la reserva recién creada', async ({ reservas, request }, testInfo) => {
  // Una reserva previa evita que un mensaje con el primer ID fijo pase por correcto.
  const prior = await request.post(bookingsPath, { data: { customerName: 'Huésped previo', roomId: 'R102', nights: 1 } });
  expect(prior.status()).toBe(201);
  const { data: previousBooking } = await prior.json();
  await reservas.abrir();
  const response = await reservas.reservar(solicitud);
  const id = await verificarConfirmacion(reservas, response, testInfo);
  expect(id).not.toBe(previousBooking.id);
  await expect(reservas.reservaEnListado(id)).toBeVisible();
});

test('U4 — Chromium impide confirmar sin nombre y no se envía ningún POST', async ({ reservas, page }, testInfo) => {
  const posts = [];
  page.on('request', req => { if (req.method() === 'POST') posts.push(req.url()); });
  await reservas.abrir();
  await expect(reservas.nombre).toHaveValue('');
  await reservas.seleccionarHabitacion('R101');
  await expect(reservas.noches).toHaveValue('2');
  await reservas.confirmar();

  await expect(reservas.nombre).toBeFocused();
  const validation = await reservas.validacionNombre();
  expect(validation).toEqual({
    valueMissing: true, validationMessage: expect.stringMatching(/\S/),
    userInvalid: true, invalidFields: ['customerName'],
  });
  await expect(reservas.mensaje).toHaveText('');
  // Nueva lectura completa como límite de observación; no hay pausas arbitrarias.
  await reservas.abrir();
  await expect(reservas.listadoVacio).toBeVisible();
  await testInfo.attach('validacion-nativa.json', {
    contentType: 'application/json', body: JSON.stringify({ ...validation, posts }),
  });
  expect(posts).toEqual([]);
});

test('U5 — Actualiza la tarjeta, el selector y el listado con la misma reserva', async ({ reservas }, testInfo) => {
  await reservas.abrir();
  await expect(reservas.estadoHabitacion('R101', 'Disponible')).toBeVisible();
  await expect(reservas.opcionHabitacion('R101')).toBeEnabled();
  await expect(reservas.listadoVacio).toBeVisible();
  const response = await reservas.reservar(solicitud);
  const id = await verificarConfirmacion(reservas, response, testInfo);

  await expect(reservas.estadoHabitacion('R101', 'No disponible')).toBeVisible();
  await expect(reservas.opcionHabitacion('R101')).toHaveCount(0);
  await expect(reservas.opcionPorValor('R101')).toHaveCount(0);
  await expect(reservas.opcionHabitacion('R102')).toBeEnabled();
  await expect(reservas.reservaEnListado(id)).toBeVisible();
  await expect(reservas.listado).toHaveText(`${id} · ${solicitud.customerName} · R101 · 2 noches · CONFIRMED`, { useInnerText: true });
});
