const REPORT_TIME_ZONE = "America/Sao_Paulo";
const PAYMENT_METHODS = ["Pix", "Dinheiro", "Cartão"];
const CANCELLATION_ACTIONS = ["cancel", "cancel_salon_order", "cancelSalonOrder", "cancelDelivery", "cancel_delivery"];

export function reportDayKey(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: REPORT_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function reportPeriodStart(period, now = Date.now()) {
  if (period === "all") return null;
  const days = period === "today" ? 0 : Number(period) - 1;
  if (!Number.isInteger(days) || days < 0) return "";
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: REPORT_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(now)).map((part) => [part.type, part.value]));
  return new Date(Date.UTC(+parts.year, +parts.month - 1, +parts.day - days))
    .toISOString().slice(0, 10);
}

export function reportIncludes(value, period = "today", now = Date.now()) {
  if (!value || !Number.isFinite(Date.parse(value))) return false;
  if (period === "all") return true;
  const start = reportPeriodStart(period, now);
  if (!start) return false;
  const day = reportDayKey(value);
  return day >= start && day <= reportDayKey(now);
}

export function formatReportDate(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Data indisponível";
  return date.toLocaleString("pt-BR", { timeZone: REPORT_TIME_ZONE });
}

function amount(value) {
  return Number(value) || 0;
}

export function summarizeReports(state = {}, period = "today", now = Date.now()) {
  const allSales = Array.isArray(state.sales) ? state.sales : [];
  const sales = allSales.filter((sale) => reportIncludes(sale.at, period, now));
  const totalSold = sales.reduce((sum, sale) => sum + amount(sale.amount), 0);
  const byMethod = Object.fromEntries(PAYMENT_METHODS.map((method) => [method, 0]));

  for (const sale of sales) {
    for (const payment of Array.isArray(sale.payments) ? sale.payments : []) {
      if (Object.hasOwn(byMethod, payment.method)) {
        byMethod[payment.method] += amount(payment.value);
      }
    }
  }

  const byChannel = {
    salon: sales.filter((sale) => sale.channel === "salão").reduce((sum, sale) => sum + amount(sale.amount), 0),
    delivery: sales.filter((sale) => sale.channel === "delivery").reduce((sum, sale) => sum + amount(sale.amount), 0),
  };

  const drivers = (Array.isArray(state.users) ? state.users : [])
    .filter((user) => user.role === "driver")
    .map((driver) => {
      const driverSales = sales.filter((sale) => sale.driver === driver.id);
      const payments = driverSales.flatMap((sale) => Array.isArray(sale.payments) ? sale.payments : []);
      const paymentTotals = Object.fromEntries(PAYMENT_METHODS.map((method) => [
        method,
        payments.filter((payment) => payment.method === method).reduce((sum, payment) => sum + amount(payment.value), 0),
      ]));
      return {
        id: driver.id,
        name: driver.name,
        total: driverSales.reduce((sum, sale) => sum + amount(sale.amount), 0),
        payments: paymentTotals,
      };
    });

  const pendingRemittances = allSales.filter((sale) =>
    sale.driver &&
    sale.shift === state.shift?.id &&
    (Array.isArray(sale.payments) ? sale.payments : []).some((payment) => payment.method === "Dinheiro") &&
    !sale.remittedAt
  );

  const audit = Array.isArray(state.audit) ? state.audit : [];
  const cancellations = audit.filter((entry) =>
    CANCELLATION_ACTIONS.includes(entry.action) &&
    reportIncludes(entry.at, period, now)
  );

  return {
    sales,
    totalSold,
    averageTicket: sales.length ? Math.round(totalSold / sales.length) : 0,
    byMethod,
    byChannel,
    drivers,
    pendingRemittances,
    cancellations,
  };
}

function csvCell(value) {
  const raw = String(value ?? "");
  const formulaCandidate = raw.replace(/^[\u0000-\u0020]+/, "");
  const safe = /^[=+@-]/.test(formulaCandidate) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function csvMoney(cents) {
  return (amount(cents) / 100).toFixed(2).replace(".", ",");
}

export function buildReportCsv(sales = []) {
  const rows = [
    ["ID", "Data", "Canal", "Referência", "Total (R$)", "Pix (R$)", "Dinheiro (R$)", "Cartão (R$)"],
    ...(Array.isArray(sales) ? sales : []).map((sale) => {
      const payments = Array.isArray(sale.payments) ? sale.payments : [];
      return [
        sale.id,
        formatReportDate(sale.at),
        sale.channel,
        sale.ref,
        csvMoney(sale.amount),
        ...PAYMENT_METHODS.map((method) => csvMoney(
          payments.filter((payment) => payment.method === method).reduce((sum, payment) => sum + amount(payment.value), 0)
        )),
      ];
    }),
  ];
  return "\uFEFF" + rows.map((row) => row.map(csvCell).join(";")).join("\n");
}
