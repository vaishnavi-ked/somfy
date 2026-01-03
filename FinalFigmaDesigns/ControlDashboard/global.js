// There is currently no JavaScript code here.

require([
  'baja!',
  'baja!control:NumericOverride',
  'baja!control:BooleanOverride'
], function (
  baja,
  NumericOverride,
  BooleanOverride
) {
  "use strict";
  
  const sub = new baja.Subscriber();
  let refreshTimeout;

  function fetchLatestAlarm(mocoPath, motorName) {
    return new Promise((resolve, reject) => {
      var query = baja.Ord.make(
        `local:|fox:|alarm:|bql:select * where source like '%${motorName}%'`
      );

      query.get().then(function (table) {
        let alarms = [];
        let allSources = new Set();

        table.cursor({
          each: function () {
            const source = String(this.get("source"));
            const alarmData = String(this.get("alarmData"));
            const timestamp = new Date(this.get("timestamp"));

            allSources.add(source);

            if (source.includes(mocoPath)) {
              const match = alarmData.match(/msgText=([^,]*)/);
              if (match) {
                alarms.push({
                  source: source,
                  message: match[1],
                  timestamp: timestamp
                });
              }
            }
          }
        }).then(() => {
          const latestAlarm = alarms.length > 0 
            ? alarms.reduce((latest, alarm) => 
                alarm.timestamp > latest.timestamp ? alarm : latest
              ) 
            : null;
          resolve(latestAlarm);
        });
      }).catch(reject);
    });
  }
  
  async function initialize() {
    try {
      initPagination();
      
      const floorId = localStorage.getItem('selectedMotorId');
      const mocoId = localStorage.getItem('floorMocoId');
      
      console.log("Retrieved from localStorage - floorId:", floorId, "mocoId:", mocoId);
      
      if (!floorId || !mocoId) {
        showError('No controller selected. Please select a motor from the main page.');
        return;
      }

      const mocoPath = `station:|slot:/Drivers/somfy/maincontroller/Floor${floorId}/Moco${mocoId}`;
      console.log("Constructed mocoPath:", mocoPath);

      const motors = await getMotorsWithStatus(mocoPath);
      if (motors.length === 0) {
        showError('No motors found for the selected controller');
        return;
      }
      
      allMotors = motors; 
      displayMotorCards(motors);
    } catch (error) {
      console.error("Initialization error:", error);
      showError(`Failed to load motor data: ${error.message}`);
    }
  }

  async function getMotorsWithStatus(mocoPath) {
    try {
      console.log("Getting motors for path:", mocoPath);
      const motorNames = await getFolderNames(mocoPath);
      console.log("Found motors:", motorNames);
      
      const motors = [];
      let validMotorCount = 0;
      
      for (const motorName of motorNames) {
        if (motorName.toLowerCase() === 'mocofault') {
          console.log("Skipping MocoFault folder");
          continue;
        }

        const motorPath = `${mocoPath}/${motorName}`;
        const positionPath = `${motorPath}/position`;
        
        if (!(await pointExists(positionPath))) {
          console.log(`Position point not found for ${motorName}, skipping`);
          continue;
        }

        const position = await getPointValue(positionPath);
        if (position === null) {
          console.log(`Could not get position value for ${motorName}, skipping`);
          continue;
        }

        let error = "No fault";
        const errorPath = `${motorPath}/error`;
        if (await pointExists(errorPath)) {
          const errorValue = await getPointValue(errorPath);
          error = errorValue ? "Fault" : "No fault";
        }
        
        let latestAlarm = null;
        try {
          latestAlarm = await fetchLatestAlarm(motorPath, motorName);
        } catch (alarmError) {
          console.log(`Error fetching alarm for ${motorName}:`, alarmError);
        }
        
        validMotorCount++;
        motors.push({
          id: validMotorCount,
          name: motorName,
          position: position,
          error: error,
          alarm: latestAlarm ? latestAlarm.message : null,
          path: motorPath
        });
        
        console.log(`Added motor ${motorName} with position ${position}%`);
      }
      
      return motors;
    } catch (error) {
      console.error("Error in getMotorsWithStatus:", error);
      throw error;
    }
  }

  function getFolderNames(parentPath) {
    return new Promise((resolve, reject) => {
      baja.Ord.make(parentPath).get({ subscriber: sub })
        .then(parent => {
          if (!parent) {
            console.warn("Parent folder not found:", parentPath);
            resolve([]);
            return;
          }
          
          const names = parent.getSlots()
            .properties()
            .isComponent()
            .toArray()
            .map(slot => slot.getName());
            
          console.log(`Found folder names at ${parentPath}:`, names);
          resolve(names);
        })
        .catch(err => {
          console.error("Error getting folder names:", err);
          reject(err);
        });
    });
  }

  async function pointExists(path) {
    try {
      const point = await baja.Ord.make(path).get({ subscriber: sub });
      return point && point.has('out');
    } catch (error) {
      console.log(`Point existence check failed for ${path}:`, error);
      return false;
    }
  }

  async function getPointValue(path) {
    try {
      const point = await baja.Ord.make(path).get({ subscriber: sub });
      if (!point || !point.has('out')) {
        console.log(`Point or out slot not found at ${path}`);
        return null;
      }
      const value = (await point.get('out')).getValue();
      console.log(`Got value from ${path}:`, value);
      return value;
    } catch (error) {
      console.log(`Error getting point value from ${path}:`, error);
      return null;
    }
  }
  
  let currentPage = 1;
  let motorsPerPage = getItemsPerPage();
  let allMotors = [];
  let motorState = {};

  function getItemsPerPage() {
    if (window.innerWidth >= 1920) return 8;
    if (window.innerWidth >= 1600) return 8;
    if (window.innerWidth >= 768) return 6;
    return 6;
  }

  function handleResize() {
    const newItemsPerPage = getItemsPerPage();
    
    if (newItemsPerPage !== motorsPerPage) {
      motorsPerPage = newItemsPerPage;
      const firstItemIndex = (currentPage - 1) * motorsPerPage;
      currentPage = Math.max(1, Math.floor(firstItemIndex / motorsPerPage) + 1);
      displayMotorCards();
    }
  }

  window.addEventListener('resize', handleResize);

  function updatePageDisplay() {
    const pageDisplay = document.querySelector('.pagination-text');
    if (pageDisplay) {
      pageDisplay.textContent = `Page ${currentPage}`;
    }
  }

  function initPagination() {
    updatePageDisplay();
    
    const prevBtn = document.querySelector('.pagination-button:first-child');
    const nextBtn = document.querySelector('.pagination-button:last-child');
    
    if (prevBtn) {
      prevBtn.addEventListener('click', function() {
        if (currentPage > 1) {
          currentPage--;
          updatePageDisplay();
          displayMotorCards();
        }
      });
    }
    
    if (nextBtn) {
      nextBtn.addEventListener('click', function() {
        if (currentPage * motorsPerPage < allMotors.length) {
          currentPage++;
          updatePageDisplay();
          displayMotorCards();
        }
      });
    }
  }

  function updatePaginationControls() {
    const prevBtn = document.querySelector('.pagination-button:first-child');
    const nextBtn = document.querySelector('.pagination-button:last-child');
    
    if (prevBtn) {
      prevBtn.style.opacity = currentPage > 1 ? '1' : '0.5';
      prevBtn.style.pointerEvents = currentPage > 1 ? 'auto' : 'none';
    }
    
    if (nextBtn) {
      const hasMorePages = currentPage * motorsPerPage < allMotors.length;
      nextBtn.style.opacity = hasMorePages ? '1' : '0.5';
      nextBtn.style.pointerEvents = hasMorePages ? 'auto' : 'none';
    }
  }

  function displayMotorCards() {
    const container = document.querySelector('.motors-grid');
    if (!container) return;
    
    container.innerHTML = '';
    
    if (!allMotors.length) {
      container.innerHTML = '<div style="text-align: center; padding: 2rem;">No motors found</div>';
      return;
    }

    const startIndex = (currentPage - 1) * motorsPerPage;
    const endIndex = startIndex + motorsPerPage;
    const motorsToDisplay = allMotors.slice(startIndex, endIndex);
    
    motorsToDisplay.forEach(motor => {
      const motorCard = document.createElement('article');
      motorCard.className = 'motor-card';
      motorCard.dataset.motorPath = motor.path;
      
      const positionPercent = `${motor.position}%`;
      
      motorCard.innerHTML = `
        <header class="motor-card__header">
          <h2 class="motor-card__title">Motor ${motor.id}</h2>
          <img src="${motor.error === 'Fault' ? 'https://localhost/ord?file:^rc/FinalFigmaDesigns/ControlDashboard/images/37_2599.svg' : 'https://localhost/ord?file:^rc/FinalFigmaDesigns/ControlDashboard/images/37_2488.svg'}" 
               alt="${motor.error === 'Fault' ? 'Error' : 'Success'} Status" 
               class="status-icon">
        </header>
        <div class="motor-card__body">
          ${motor.alarm ? `<div class="error-message">Error: ${motor.alarm}</div>` : ''}
          <div class="slats-visualization" style="--position: ${positionPercent}">
            <div class="slats-open"></div>
            <div class="slats-closed"></div>
          </div>
          <div class="slider-control" style="--position: ${positionPercent}">
            <div class="slider-track">
              <div class="slider-fill"></div>
            </div>
            <div class="slider-dragger"></div>
          </div>
          <div class="motor-controls">
            <div class="position-control">
              <span class="position-label">Position</span>
              <div class="position-display">
                <span class="position-value">${motor.position}%</span>
              </div>
              <div class="position-buttons">
                <button class="position-button" onclick="window.moveMotor('${motor.path}', 'up')">
                  <img src="https://localhost/ord?file:^rc/FinalFigmaDesigns/ControlDashboard/images/37_2470.svg" alt="Up arrow background" class="btn-bg">
                  <img src="https://localhost/ord?file:^rc/FinalFigmaDesigns/ControlDashboard/images/37_2471.svg" alt="Up arrow" class="btn-icon">
                </button>
                <button class="position-button" onclick="window.moveMotor('${motor.path}', 'down')">
                  <img src="https://localhost/ord?file:^rc/FinalFigmaDesigns/ControlDashboard/images/37_2475.svg" alt="Down arrow background" class="btn-bg">
                  <img src="https://localhost/ord?file:^rc/FinalFigmaDesigns/ControlDashboard/images/37_2476.svg" alt="Down arrow" class="btn-icon">
                </button>
              </div>
            </div>
            <button class="quick-close-button" onclick="window.toggleMotor('${motor.path}')">
              <span>${motorState[motor.path] ? "Quick Open" : "Quick Close"}</span>
              <img src="https://localhost/ord?file:^rc/FinalFigmaDesigns/ControlDashboard/images/37_2483.svg" alt="Quick close icon">
            </button>
          </div>
        </div>
      `;
      
      container.appendChild(motorCard);
    });
    
    updatePaginationControls();
  }

  let isUpdating = false;

  window.moveMotor = async function(path, direction) {
    if (isUpdating) return;
    isUpdating = true;
    try {
      const actionPath = `${path}/position`;
      console.log(`Moving motor ${direction} at path: ${actionPath}`);
      
      const point = await baja.Ord.make(actionPath).get({ subscriber: sub });

      if (!point || !point.has('out')) {
        throw new Error('Position point not found');
      }

      let currentValue = await getPointValue(actionPath) || 0;
      let newValue = direction === 'up' ? Math.max(0, currentValue - 5) : Math.min(100, currentValue + 5);

      console.log(`Current position: ${currentValue}%, New position: ${newValue}%`);

      const override = baja.$("control:NumericOverride", {
        value: newValue,
        duration: baja.RelTime.make({ seconds: 0 })
      });

      await point.invoke({
        slot: 'override',
        value: override
      });

      await waitForPositionUpdate(path, newValue);
      updateMotorCardUI(path, newValue);
      showMessage(`Motor moved ${direction} to ${newValue}%`);
    } catch (error) {
      console.error("Error in moveMotor:", error);
      showError(`Failed to move motor: ${error.message}`);
    } finally {
      isUpdating = false;
    }
  };
  
  async function waitForPositionUpdate(path, expectedValue, attempts = 10) {
    for (let i = 0; i < attempts; i++) {
      const current = await getPointValue(`${path}/position`);
      console.log(`Attempt ${i + 1}: current = ${current}, expected = ${expectedValue}`);
      
      if (Math.abs(current - expectedValue) < 0.1) return true;
      
      await new Promise(resolve => setTimeout(resolve, 300));
    }
    throw new Error('Position update not confirmed');
  }

  window.toggleMotor = async function(path) {
    if (isUpdating) return;
    isUpdating = true;
    try {
      const ordPath = `${path}/openclose`;
      console.log(`Toggling motor at path: ${ordPath}`);
      
      const point = await baja.Ord.make(ordPath).get({ lease: true });

      if (!point) {
        throw new Error("Control point not found");
      }

      const motorStatus = await point.get("out").getValue();
      console.log("Current motor status:", motorStatus);

      const actionToInvoke = motorStatus ? "emergencyInactive" : "emergencyActive";
      console.log("Action to invoke:", actionToInvoke);

      if (!point.has(actionToInvoke)) {
        throw new Error(`The action '${actionToInvoke}' is not available on this point.`);
      }

      await point.invoke(actionToInvoke);
      console.log(`Motor ${motorStatus ? "stopped" : "started"} successfully`);

      motorState[path] = !motorStatus;
      const newPosition = motorState[path] ? 0 : 100;
      await setMotorPosition(path, newPosition);

      updateButtonState(path);
      updateMotorCardUI(path, newPosition);

      showMessage(`Motor ${motorState[path] ? "started" : "stopped"}`);
    } catch (error) {
      console.error("Error in toggleMotor:", error);
      showError(`Failed to toggle motor: ${error.message}`);
    } finally {
      isUpdating = false;
    }
  };

  window.setMotorPosition = async function(path, position) {
    if (isUpdating) return;
    isUpdating = true;
    position = parseInt(position);
    if (isNaN(position)) {
      showError('Please enter a valid number');
      isUpdating = false;
      return;
    }
    position = Math.max(0, Math.min(100, position));

    try {
      const point = await baja.Ord.make(`${path}/position`).get({ lease: true });
      if (!point || !point.has('override')) {
        throw new Error('Position point not found');
      }

      console.log(`Setting motor position to ${position}% at path: ${path}/position`);

      const override = baja.$("control:NumericOverride", {
        value: position,
        duration: baja.RelTime.make({ seconds: 0 })
      });

      await point.invoke({
        slot: 'override',
        value: override
      });

      await new Promise(resolve => setTimeout(resolve, 500));

      const updatedValue = await getPointValue(`${path}/position`);
      updateMotorCardUI(path, updatedValue);
      showMessage(`Position set to ${updatedValue}%`);
    } catch (error) {
      console.error("Error in setMotorPosition:", error);
      showError(`Failed to set position: ${error.message}`);
    } finally {
      isUpdating = false;
    }
  };

  function updateMotorCardUI(path, position) {
    const motorCard = document.querySelector(`.motor-card[data-motor-path="${path}"]`);
    if (!motorCard) {
      console.error(`Motor card not found for path: ${path}`);
      return;
    }

    const positionValue = motorCard.querySelector('.position-value');
    if (positionValue) {
      positionValue.textContent = `${position}%`;
    }

    const slatsViz = motorCard.querySelector('.slats-visualization');
    const sliderControl = motorCard.querySelector('.slider-control');
    
    if (slatsViz) {
      slatsViz.style.setProperty('--position', `${position}%`);
    }
    if (sliderControl) {
      sliderControl.style.setProperty('--position', `${position}%`);
    }
  }

  async function updateButtonState(path) {
    try {
      const ordPath = `${path}/openclose`;
      const point = await baja.Ord.make(ordPath).get({ lease: true });

      if (!point) {
        throw new Error("Control point not found");
      }

      const motorStatus = motorState[path] ?? (await point.get("out").getValue());
      console.log(`Updating button state for ${path}:`, motorStatus ? "Open" : "Close");

      const quickCloseButton = document.querySelector(`.motor-card[data-motor-path="${path}"] .quick-close-button span`);
      if (quickCloseButton) {
        quickCloseButton.textContent = motorStatus ? "Quick Open" : "Quick Close";
      }
    } catch (error) {
      console.error("Error updating button state:", error);
    }
  }

  function showError(message) {
    console.error("Showing error:", message);
    const alertElement = document.createElement('div');
    alertElement.textContent = message;
    alertElement.style.cssText = `
      position: fixed;
      bottom: 20px;
      left: 50%;
      transform: translateX(-50%);
      padding: 10px 20px;
      background-color: #ff4444;
      color: white;
      border-radius: 5px;
      z-index: 1000;
    `;
    
    document.body.appendChild(alertElement);
    
    setTimeout(() => {
      alertElement.remove();
    }, 3000);
  }

  function showMessage(message) {
    console.log("Showing message:", message);
    const messageElement = document.createElement('div');
    messageElement.textContent = message;
    messageElement.style.cssText = `
      position: fixed;
      bottom: 20px;
      left: 50%;
      transform: translateX(-50%);
      padding: 10px 20px;
      background-color: #00C851;
      color: white;
      border-radius: 5px;
      z-index: 1000;
    `;
    
    document.body.appendChild(messageElement);
    
    setTimeout(() => {
      messageElement.remove();
    }, 3000);
  }

  initialize();
});