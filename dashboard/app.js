// -- Helpers --
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const getJson = async (path) => {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path} returned ${response.status}`);
  return response.json();
};
Chart.defaults.font.family = "Inter, system-ui, sans-serif";
Chart.defaults.color = css("--muted");
Chart.defaults.borderColor = css("--grid");

// -- Icons (Lucide style, inline) --
const ICONS = {
  heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  droplet: '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/>',
  gauge: '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
  activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  cigarette: '<path d="M18 12H2v4h16"/><path d="M22 12v4"/><path d="M7 12v4"/><path d="M18 8c0-2.5-2-2.5-2-5"/><path d="M22 8c0-2.5-2-2.5-2-5"/>',
  trend: '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>',
  pie: '<path d="M21.21 15.89A10 10 0 1 1 8 2.83"/><path d="M22 12A10 10 0 0 0 12 2v10z"/>',
  clip: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
};
const iconSvg = (name) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
document.querySelectorAll("[data-icon]").forEach((node) => { node.innerHTML = iconSvg(node.dataset.icon); });

// -- Chart plugins --
const valueLabels = {
  id: "valueLabels",
  afterDatasetsDraw(chart, _args, options) {
    if (!options.format) return;
    const { ctx } = chart;
    ctx.save();
    ctx.fillStyle = css("--text");
    ctx.font = "600 12px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";
    chart.getDatasetMeta(0).data.forEach((element, index) => {
      ctx.fillText(options.format(chart.data.datasets[0].data[index]), element.x, element.y - 9);
    });
    ctx.restore();
  },
};
const centerText = {
  id: "centerText",
  afterDraw(chart, _args, options) {
    if (!options.text) return;
    const { ctx, chartArea } = chart;
    const x = (chartArea.left + chartArea.right) / 2;
    const y = (chartArea.top + chartArea.bottom) / 2;
    ctx.save();
    ctx.textAlign = "center";
    ctx.fillStyle = css("--text");
    ctx.font = "700 26px Inter, system-ui, sans-serif";
    ctx.fillText(options.text, x, y + 4);
    ctx.fillStyle = css("--muted");
    ctx.font = "12px Inter, system-ui, sans-serif";
    ctx.fillText(options.sub, x, y + 22);
    ctx.restore();
  },
};
const barFill = (top, bottom) => (context) => {
  const { ctx, chartArea } = context.chart;
  if (!chartArea) return top;
  const gradient = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
  gradient.addColorStop(0, top);
  gradient.addColorStop(1, bottom);
  return gradient;
};
const baseOptions = (format) => ({
  responsive: true,
  maintainAspectRatio: false,
  plugins: { legend: { display: false }, valueLabels: { format } },
});

// -- KPI cards --
function renderKpis(s) {
  const d = s.deltas;
  const items = [
    ["users", "Patients in analysis", String(s.patients), null, "", "#1d63e0"],
    ["heart", "Mean HbA1c", `${s.mean_hba1c.toFixed(2)} %`, [d.mean_hba1c, "", 2, "down"], "", "#12805c"],
    ["droplet", "HbA1c at target (7.0 % or lower)", `${s.pct_hba1c_at_target.toFixed(1)} %`, [d.pct_hba1c_at_target, " pts", 1, "up"], "", "#7c3aed"],
    ["gauge", "Blood pressure controlled (below 130/80)", `${s.pct_bp_controlled.toFixed(1)} %`, [d.pct_bp_controlled, " pts", 1, "up"], "", "#ea7c1a"],
    ["activity", "With coronary artery disease", `${s.pct_with_cad.toFixed(1)} %`, null, "", "#0e9aa7"],
    ["cigarette", "Current smokers", `${s.pct_current_smoker.toFixed(1)} %`, null, "", "#65a30d"],
  ];
  const container = document.getElementById("kpis");
  items.forEach(([icon, label, value, delta, , color]) => {
    const card = document.createElement("div");
    card.className = "kpi";
    const badge = document.createElement("span");
    badge.className = "ico";
    badge.style.background = color;
    badge.innerHTML = iconSvg(icon);
    const labelNode = document.createElement("span");
    labelNode.className = "l";
    labelNode.textContent = label;
    const valueNode = document.createElement("strong");
    valueNode.textContent = value;
    const note = document.createElement("div");
    note.className = "d";
    if (delta) {
      const [change, unit, digits, better] = delta;
      const improved = better === "up" ? change > 0 : change < 0;
      note.classList.add(change === 0 ? "flat" : improved ? "good" : "bad");
      note.textContent = change === 0 ? "No change vs prior visit" : `${change > 0 ? "\u25B2" : "\u25BC"} ${Math.abs(change).toFixed(digits)}${unit} vs prior visit`;
    } else {
      note.textContent = "Point in time";
    }
    card.append(badge, labelNode, valueNode, note);
    container.append(card);
  });
}

// -- Charts --
function renderTrend(data) {
  new Chart(document.getElementById("trendChart"), {
    type: "line",
    data: { labels: data.labels, datasets: [{ data: data.values, borderColor: css("--accent"), backgroundColor: `rgba(${css("--accent-rgb")},0.15)`, fill: true, tension: 0.25, pointRadius: 5, pointBackgroundColor: css("--accent") }] },
    options: { ...baseOptions((v) => v.toFixed(2)), scales: { y: { grace: "12%", title: { display: true, text: "HbA1c (%)" } } } },
  });
}

function renderBars(canvasId, data, colors, format, scales) {
  new Chart(document.getElementById(canvasId), {
    type: "bar",
    data: { labels: data.labels, datasets: [{ data: data.values, backgroundColor: barFill(...colors), borderRadius: 6 }] },
    options: { ...baseOptions(format), scales },
  });
}

function renderRisk(data) {
  const colors = ["#2e9e6b", "#e3a008", "#d64545"];
  const total = data.values.reduce((sum, value) => sum + value, 0);
  new Chart(document.getElementById("riskChart"), {
    type: "doughnut",
    data: { labels: data.labels, datasets: [{ data: data.values, backgroundColor: colors, borderWidth: 0 }] },
    options: { responsive: true, maintainAspectRatio: false, cutout: "62%", plugins: { legend: { display: false }, centerText: { text: String(total), sub: "patients" } } },
    plugins: [centerText],
  });
  const legend = document.getElementById("riskLegend");
  data.labels.forEach((label, index) => {
    const item = document.createElement("li");
    const dot = document.createElement("i");
    dot.style.background = colors[index];
    const text = document.createElement("span");
    text.textContent = `${label} (${((100 * data.values[index]) / total).toFixed(1)} %)`;
    item.append(dot, text);
    legend.append(item);
  });
  document.getElementById("riskNote").textContent = data.note;
}

// -- Data quality table and insights --
function renderQuality(rows) {
  const body = document.getElementById("qualityRows");
  rows.forEach((row) => {
    const tr = document.createElement("tr");
    [row.description, row.checked, row.failed, `${row.pass_rate} %`].forEach((value, index) => {
      const td = document.createElement("td");
      td.textContent = value;
      if (index === 2) td.className = row.failed > 0 ? "bad" : "good";
      tr.append(td);
    });
    const status = document.createElement("td");
    const pill = document.createElement("span");
    pill.className = row.failed > 0 ? "pill" : "pill ok";
    pill.textContent = row.failed > 0 ? "Flagged" : "Clean";
    status.append(pill);
    tr.append(status);
    body.append(tr);
  });
}

function renderInsights(summary, trend, risk, quality) {
  const total = risk.values.reduce((sum, value) => sum + value, 0);
  const flagged = quality.reduce((sum, row) => sum + row.failed, 0);
  const first = trend.values[0];
  const last = trend.values[trend.values.length - 1];
  const items = [
    `Mean HbA1c moved from ${first.toFixed(2)} % to ${last.toFixed(2)} % across ${trend.labels.length} quarters.`,
    `${summary.pct_bp_controlled.toFixed(1)} % of patients have blood pressure below 130/80.`,
    `${((100 * risk.values[0]) / total).toFixed(1)} % of patients are in the lower risk factor tier.`,
    `${flagged} records were flagged by quality checks and excluded from the charts.`,
  ];
  const list = document.getElementById("insights");
  items.forEach((text) => {
    const li = document.createElement("li");
    li.textContent = text;
    list.append(li);
  });
}

// -- Load everything --
async function init() {
  try {
    const [summary, trend, distribution, bp, risk, quality] = await Promise.all([
      getJson("/api/summary"), getJson("/api/hba1c/trend"), getJson("/api/hba1c/distribution"),
      getJson("/api/bp/control-by-age"), getJson("/api/risk/tiers"), getJson("/api/data-quality"),
    ]);
    document.getElementById("asOf").textContent = new Date(`${summary.report_date}T00:00:00`).toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "numeric" });
    renderKpis(summary);
    renderTrend(trend);
    renderBars("distributionChart", distribution, ["#3b82f6", "#1d4ed8"], (v) => v, { y: { beginAtZero: true, grace: "12%" } });
    renderBars("bpChart", bp, ["#2dd4bf", "#0f766e"], (v) => `${v}%`, { y: { min: 0, max: 100, ticks: { callback: (v) => `${v}%` } } });
    renderRisk(risk);
    renderQuality(quality);
    renderInsights(summary, trend, risk, quality);
  } catch (error) {
    const box = document.getElementById("error");
    box.textContent = `Could not load data: ${error.message}. Is the API running?`;
    box.hidden = false;
  }
}
init();
