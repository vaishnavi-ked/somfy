// ---------------- Temperature Gauge ----------------
const gaugeArc = document.getElementById('gaugeArc');
const pointer = document.getElementById('gaugePointer');
const tempText = document.getElementById('tempText');

const tempCenterX = 100;
const tempCenterY = 110;
const tempRadius = 90;
const tempStartAngle = 240;
const tempSweepAngle = 241; // 270° arc

// Convert polar → Cartesian
function polarToCartesian(cx, cy, r, angleInDegrees) {
  const angle = (angleInDegrees - 90) * Math.PI / 180;
  return { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) };
}

// Build arc path
function describeArc(cx, cy, r, startAngle, endAngle) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle > 180 ? 1 : 0;
  return ["M", start.x, start.y, "A", r, r, 0, largeArc, 0, end.x, end.y].join(" ");
}

// Initialize Temperature Gauge
gaugeArc.setAttribute("d", describeArc(tempCenterX, tempCenterY, tempRadius, tempStartAngle, tempStartAngle + tempSweepAngle));

function updateTempGauge(temp) {
  const clampedTemp = Math.max(0, Math.min(100, temp));
  const angle = tempStartAngle + (clampedTemp / 100) * tempSweepAngle;
  const point = polarToCartesian(tempCenterX, tempCenterY, tempRadius, angle);

  pointer.setAttribute("cx", point.x);
  pointer.setAttribute("cy", point.y);
  pointer.setAttribute("fill", getTempPointerColor(clampedTemp));
  tempText.textContent = `${clampedTemp}°C`;
}

function getTempPointerColor(temp) {
  if (temp <= 35) return '#22c55e';
  if (temp <= 50) return '#A8F087';
  if (temp <= 65) return '#fbbf24';
  if (temp <= 83) return '#f97316';
  return '#ef4444';
}

// Demo for Temperature Gauge
updateTempGauge(15);
let tempValue = 15;
setInterval(() => {
  tempValue = (tempValue + 5) % 100;
  updateTempGauge(tempValue);
}, 1500);

// Rain Gauge Script
  const gaugeArc1 = document.getElementById('gaugeArc1');
  const gaugeArcBg = document.createElementNS('http://www.w3.org/2000/svg', 'path'); // Background arc
  const pointer1 = document.getElementById('gaugePointer1');
  const rainText = document.getElementById('rainText');

  // Add background arc to SVG
  gaugeArc1.parentNode.insertBefore(gaugeArcBg, gaugeArc1);

  const rainCenterX = 100;
  const rainCenterY = 110;
  const rainRadius = 90;
  const rainStartAngle = 240;
  const rainSweepAngle = 241;

  // Convert polar to cartesian for arc
  function polarToCartesian(cx, cy, r, angleInDegrees) {
    const angle = (angleInDegrees - 90) * Math.PI / 180;
    return {
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle)
    };
  }

  // Build arc path
  function describeArc(cx, cy, r, startAngle, endAngle) {
    const start = polarToCartesian(cx, cy, r, endAngle);
    const end = polarToCartesian(cx, cy, r, startAngle);
    const largeArc = endAngle - startAngle > 180 ? 1 : 0;

    return [
      "M", start.x, start.y,
      "A", r, r, 0, largeArc, 0, end.x, end.y
    ].join(" ");
  }

  // Set up gauge arcs
  const rainEndAngle = rainStartAngle + rainSweepAngle;
  
  // Background arc (faint blue)
  gaugeArcBg.setAttribute("d", describeArc(rainCenterX, rainCenterY, rainRadius, rainStartAngle, rainEndAngle));
  gaugeArcBg.setAttribute("fill", "none");
  gaugeArcBg.setAttribute("stroke", "#a0c8f0"); // Faint blue
  gaugeArcBg.setAttribute("stroke-width", "20");
  gaugeArcBg.setAttribute("stroke-linecap", "round");
  
  // Foreground arc (dark blue - will be updated)
  gaugeArc1.setAttribute("d", describeArc(rainCenterX, rainCenterY, rainRadius, rainStartAngle, rainStartAngle)); // Start with 0
  gaugeArc1.setAttribute("fill", "none");
  gaugeArc1.setAttribute("stroke", "#1e6fcc"); // Dark blue
  gaugeArc1.setAttribute("stroke-width", "20");
  gaugeArc1.setAttribute("stroke-linecap", "round");

  // Update pointer and arc
  function updateRainGauge(rain) {
    const clampedRain = Math.max(0, Math.min(100, rain));
    const angle = rainStartAngle + (clampedRain / 100) * rainSweepAngle;
    const point = polarToCartesian(rainCenterX, rainCenterY, rainRadius, angle);

    // Update foreground arc to show progress
    gaugeArc1.setAttribute("d", describeArc(rainCenterX, rainCenterY, rainRadius, rainStartAngle, angle));
    
    // Update pointer position
    pointer1.setAttribute("cx", point.x);
    pointer1.setAttribute("cy", point.y);
     pointer1.setAttribute("fill", "#1e6fcc"); // Dark blue pointer
    rainText.textContent = `${clampedRain}%`;
  }

  // Initialize rain gauge
  updateRainGauge(50); // set initial rain chance


    // Select all nav items
  const navItems = document.querySelectorAll('.nav-item');

  navItems.forEach(item => {
    item.addEventListener('click', function (e) {
      e.preventDefault(); // prevent page reload if href="#"

      // Remove "active" from all
      navItems.forEach(el => el.classList.remove('active'));

      // Add "active" to clicked one
      this.classList.add('active');
    });
  });