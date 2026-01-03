// There is currently no JavaScript code here.

require([
  'baja!',
  'baja!control:NumericWritable',
  'baja!control:BooleanWritable',
  'baja!control:StringWritable'
], function (
  baja,
  NumericWritable,
  BooleanWritable,
  StringWritable
) {
  "use strict";

  const sub = new baja.Subscriber();

  // Define the ORDs (Object Reference Descriptors) for the sensor points
  const sensorOrds = {
    luxLevel: {
      east: "station:|slot:/Drivers/BacnetNetwork/New_BACnet_Node/points/SunSenFbEst",
      west: "station:|slot:/Drivers/BacnetNetwork/New_BACnet_Node/points/SunSenFbWst",
      north: "station:|slot:/Drivers/BacnetNetwork/New_BACnet_Node/points/SunSenFbNrt",
      south: "station:|slot:/Drivers/BacnetNetwork/New_BACnet_Node/points/SunSenFbSot"
    },
    occupancy: {
      zone1: "station:|slot:/Drivers/somfy/occupancy/occupancyZone1",
      zone2: "station:|slot:/Drivers/somfy/occupancy/occupancyZone2",
      zone3: "station:|slot:/Drivers/somfy/occupancy/occupancyZone3",
      zone4: "station:|slot:/Drivers/somfy/occupancy/occupancyZone4"
    },
    lightLevel: {
      zone1: "station:|slot:/Drivers/somfy/LightLevel/zone1",
      zone2: "station:|slot:/Drivers/somfy/LightLevel/zone2",
      zone3: "station:|slot:/Drivers/somfy/LightLevel/zone3",
      zone4: "station:|slot:/Drivers/somfy/LightLevel/zone4"
    },
    temperature: "station:|slot:/Drivers/somfy/Tempreature",
    windSpeed: "station:|slot:/Drivers/somfy/Wind/windSpeed",
    windDirection: "station:|slot:/Drivers/somfy/Wind/windDirection",
    rainStatus: "station:|slot:/Drivers/somfy/rainValue"
  };

  // ---------------- Common Gauge Math ----------------
  function polarToCartesian(cx, cy, r, angleInDegrees) {
    const angle = (angleInDegrees - 90) * Math.PI / 180;
    return { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) };
  }

  function describeArc(cx, cy, r, startAngle, endAngle) {
    const start = polarToCartesian(cx, cy, r, endAngle);
    const end = polarToCartesian(cx, cy, r, startAngle);
    const largeArc = endAngle - startAngle > 180 ? 1 : 0;

    return ["M", start.x, start.y, "A", r, r, 0, largeArc, 0, end.x, end.y].join(" ");
  }

  // ---------------- Temperature Gauge ----------------
  const gaugeArc = document.getElementById('gaugeArc');
  const pointer = document.getElementById('gaugePointer');
  const tempText = document.getElementById('tempText');

  const tempCenterX = 100;
  const tempCenterY = 110;
  const tempRadius = 90;
  const tempStartAngle = 240;
  const tempSweepAngle = 241; // ~270°

  if (gaugeArc) {
    gaugeArc.setAttribute("d", describeArc(tempCenterX, tempCenterY, tempRadius, tempStartAngle, tempStartAngle + tempSweepAngle));
  }

  function getTempPointerColor(temp) {
    if (temp <= 35) return '#22c55e';  // green
    if (temp <= 50) return '#A8F087';  // light green
    if (temp <= 65) return '#fbbf24';  // yellow
    if (temp <= 83) return '#f97316';  // orange
    return '#ef4444';                  // red
  }

  function updateTempGauge(temp) {
    if (!gaugeArc || !pointer || !tempText) return;
    
    const clampedTemp = Math.max(0, Math.min(100, temp));
    const angle = tempStartAngle + (clampedTemp / 100) * tempSweepAngle;
    const point = polarToCartesian(tempCenterX, tempCenterY, tempRadius, angle);

    pointer.setAttribute("cx", point.x);
    pointer.setAttribute("cy", point.y);
    pointer.setAttribute("fill", getTempPointerColor(clampedTemp));
    tempText.textContent = `${clampedTemp}°C`;
  }

  // ---------------- Rain Gauge ----------------
  const gaugeArc1 = document.getElementById('gaugeArc1');
  const pointer1 = document.getElementById('gaugePointer1');
  const rainText = document.getElementById('rainText');

  if (gaugeArc1) {
    // Background arc
    const gaugeArcBg = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    gaugeArc1.parentNode.insertBefore(gaugeArcBg, gaugeArc1);

    const rainCenterX = 100;
    const rainCenterY = 110;
    const rainRadius = 90;
    const rainStartAngle = 240;
    const rainSweepAngle = 241;

    const rainEndAngle = rainStartAngle + rainSweepAngle;
    gaugeArcBg.setAttribute("d", describeArc(rainCenterX, rainCenterY, rainRadius, rainStartAngle, rainEndAngle));
    gaugeArcBg.setAttribute("fill", "none");
    gaugeArcBg.setAttribute("stroke", "#a0c8f0"); // faint blue
    gaugeArcBg.setAttribute("stroke-width", "20");
    gaugeArcBg.setAttribute("stroke-linecap", "round");

    gaugeArc1.setAttribute("d", describeArc(rainCenterX, rainCenterY, rainRadius, rainStartAngle, rainStartAngle));
    gaugeArc1.setAttribute("fill", "none");
    gaugeArc1.setAttribute("stroke", "#1e6fcc"); // dark blue
    gaugeArc1.setAttribute("stroke-width", "20");
    gaugeArc1.setAttribute("stroke-linecap", "round");
  }

  function updateRainGauge(rain) {
    if (!gaugeArc1 || !pointer1 || !rainText) return;
    
    const rainCenterX = 100;
    const rainCenterY = 110;
    const rainRadius = 90;
    const rainStartAngle = 240;
    const rainSweepAngle = 241;
    
    const clampedRain = Math.max(0, Math.min(100, rain));
    const angle = rainStartAngle + (clampedRain / 100) * rainSweepAngle;
    const point = polarToCartesian(rainCenterX, rainCenterY, rainRadius, angle);

    gaugeArc1.setAttribute("d", describeArc(rainCenterX, rainCenterY, rainRadius, rainStartAngle, angle));
    pointer1.setAttribute("cx", point.x);
    pointer1.setAttribute("cy", point.y);
    pointer1.setAttribute("fill", "#1e6fcc");
    rainText.textContent = `${clampedRain}%`;
  }

  // Fetch + update helper
  function fetchAndUpdate(ordPath, selector, isPercentage = false, callback = null) {
  console.log(`Fetching data from: ${ordPath}`);   // log ORD path

  baja.Ord.make(ordPath).get({ subscriber: sub }).then((point) => {
    let rawValue = point.getOutDisplay();
    console.log(`Raw value for ${ordPath}:`, rawValue);   // log raw string

    // let numMatch = rawValue.match(/[-+]?\d*\.?\d+/);
    // let cleaned = numMatch ? parseFloat(numMatch[0]) : 0;

    // if (isPercentage) cleaned = Math.max(0, Math.min(100, cleaned));
    // console.log(`Processed value for ${ordPath}:`, cleaned);

let cleaned;

let numMatch = rawValue.match(/[-+]?\d*\.?\d+/); // finds first number
if (numMatch) {
  console.log("Number found:", numMatch[0]); // e.g., "34.0"
} else {
  console.log("No numeric value found");
}


if (numMatch) {
  // Case: numeric string (e.g., "25.6")
  // let numMatch = rawValue.match(/[-+]?\d*\.?\d+/);
  cleaned = numMatch ? Math.round(parseFloat(numMatch[0])) : 0;  // round to whole number

  if (isPercentage) cleaned = Math.max(0, Math.min(100, cleaned));
  console.log(`Processed value for ${ordPath}:`, cleaned);
} else {
  // Case: string point (e.g., "North-South {ok} @ def")
  cleaned = rawValue.split("{")[0].trim();
}

console.log(`Processed value for ${ordPath}:`, cleaned);

    // Update text content
    const el = document.querySelector(selector);
    if (el) {
      el.textContent = isPercentage ? `${cleaned}%` : cleaned;
      console.log(`Updated selector "${selector}" with value: ${el.textContent}`);
    } else {
      console.warn(`Selector not found: ${selector}`);
    }

    if (callback) {
      console.log(`Running callback for ${ordPath}`);
      callback(cleaned);
    }
  }).catch((err) => {
    console.error(`Error fetching ${ordPath}:`, err);
  });
}

// Dashboard updates
function updateDashboard() {
  console.log("----- Dashboard Update Triggered -----");

  // Lux - Updated selectors for new HTML structure
  fetchAndUpdate(sensorOrds.luxLevel.east, '.lux-compass__label.label-east');
  fetchAndUpdate(sensorOrds.luxLevel.west, '.lux-compass__label.label-west');
  fetchAndUpdate(sensorOrds.luxLevel.north, '.lux-compass__label.label-north');
  fetchAndUpdate(sensorOrds.luxLevel.south, '.lux-compass__label.label-south');

  // Occupancy - Updated selectors
  fetchAndUpdate(sensorOrds.occupancy.zone1, '.occupancy-zone.zone1 .occupancy-count');
  fetchAndUpdate(sensorOrds.occupancy.zone2, '.occupancy-zone.zone2 .occupancy-count');
  fetchAndUpdate(sensorOrds.occupancy.zone3, '.occupancy-zone.zone3 .occupancy-count');
  fetchAndUpdate(sensorOrds.occupancy.zone4, '.occupancy-zone.zone4 .occupancy-count');

  // Light Levels - Updated selectors
  fetchAndUpdate(sensorOrds.lightLevel.zone1, '.light-level-item.light-zone1 .light-level-value');
  fetchAndUpdate(sensorOrds.lightLevel.zone2, '.light-level-item.light-zone2 .light-level-value');
  fetchAndUpdate(sensorOrds.lightLevel.zone3, '.light-level-item.light-zone3 .light-level-value');
  fetchAndUpdate(sensorOrds.lightLevel.zone4, '.light-level-item.light-zone4 .light-level-value');

  // Temperature
  fetchAndUpdate(sensorOrds.temperature, '.temp-value', false, updateTempGauge);

  // Wind
  fetchAndUpdate(sensorOrds.windSpeed, '.wind-speed');
  fetchAndUpdate(sensorOrds.windDirection, '.wind-direction');

  // Rain
  fetchAndUpdate(sensorOrds.rainStatus, '.rain-value', true, updateRainGauge);
}


  // Initialize
  updateTempGauge(0);
  updateRainGauge(0);
  updateDashboard();
  setInterval(updateDashboard, 1000);
});