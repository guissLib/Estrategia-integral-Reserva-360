const bookingsPath = '/api/bookings/bookings';

class ReservasPage {
  constructor(page) {
    this.page = page;
    this.titulo = page.getByRole('heading', { name: 'Habitaciones disponibles', level: 1 });
    this.serviciosOperativos = page.getByText('Servicios operativos', { exact: true });
    this.nombre = page.getByRole('textbox', { name: 'Nombre del huésped' });
    this.habitacion = page.getByRole('combobox', { name: 'Habitación' });
    this.noches = page.getByRole('spinbutton', { name: 'Noches' });
    this.botonConfirmar = page.getByRole('button', { name: 'Confirmar reserva' });
    this.mensaje = page.getByRole('status');
    this.listado = page.locator('#booking-list');
    this.listadoVacio = this.listado.getByText('Todavía no hay reservas.', { exact: true });
  }

  async abrir() {
    await this.page.goto('/');
    await this.serviciosOperativos.waitFor({ state: 'visible' });
  }

  estadoHabitacion(id, estado) {
    return this.page.getByRole('article').filter({ hasText: id }).getByText(estado, { exact: true });
  }

  opcionHabitacion(id) {
    return this.habitacion.getByRole('option', { name: new RegExp(`^${id}\\b`) });
  }

  opcionPorValor(id) {
    return this.habitacion.locator(`option[value="${id}"]`);
  }

  reservaEnListado(id) {
    return this.listado.getByText(id, { exact: true });
  }

  seleccionarHabitacion(id) {
    return this.habitacion.selectOption(id);
  }

  confirmar() {
    return this.botonConfirmar.click();
  }

  async reservar({ customerName, roomId, nights }) {
    await this.nombre.fill(customerName);
    await this.seleccionarHabitacion(roomId);
    await this.noches.fill(String(nights));
    const [response] = await Promise.all([
      this.page.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname === bookingsPath),
      this.confirmar(),
    ]);
    return response;
  }

  validacionNombre() {
    return this.nombre.evaluate(field => ({
      valueMissing: field.validity.valueMissing,
      validationMessage: field.validationMessage,
      userInvalid: field.matches(':user-invalid'),
      invalidFields: [...field.form.querySelectorAll(':invalid')].map(control => control.name),
    }));
  }
}

module.exports = { ReservasPage, bookingsPath };
