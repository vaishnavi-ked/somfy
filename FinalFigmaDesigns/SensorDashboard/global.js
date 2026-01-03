// There is currently no JavaScript code here.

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
    
    function fetchLatestAlarm(mocoPath, mocoName, floorName) {
        return new Promise((resolve, reject) => {
            console.log(`Checking alarms for ${mocoName} on ${floorName} at path: ${mocoPath}`);
            
            var query = baja.Ord.make(
                `local:|fox:|alarm:|bql:select * where source like '%${mocoName}%'`
            );
            console.log("query " + query);

            query.get().then(function (table) {
                let alarms = [];
                let allSources = new Set();

                table.cursor({
                    each: function () {
                        const source = String(this.get("source"));
                        const alarmData = String(this.get("alarmData"));
                        const timestamp = new Date(this.get("timestamp"));
                        console.log("source " + source + "alarmData " + alarmData + "timestamp " + timestamp);

                        allSources.add(source);
                        console.log(`Found alarm source: ${source}`);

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
                    },
                    limit: 100
                }).then(() => {
                    console.log(`All alarm sources for ${mocoPath}:`, Array.from(allSources));

                    const latestAlarm = alarms.length > 0 
                        ? alarms.reduce((latest, alarm) => 
                            alarm.timestamp > latest.timestamp ? alarm : latest
                          ) 
                        : null;

                    if (latestAlarm) {
                        console.log(`Latest alarm for ${mocoName} on ${floorName}:`, latestAlarm.message);
                    } else {
                        console.log(`No alarms found for ${mocoName} on ${floorName}`);
                    }

                    resolve(latestAlarm);
                });
            }).catch(err => {
                console.error(`Alarm query failed for ${mocoName} on ${floorName}:`, err);
                reject(err);
            });
        });
    }

    async function checkAlarmStatus(mocoPath, mocoName, floorName) {
        try {
            const alarm = await fetchLatestAlarm(mocoPath, mocoName, floorName);
            
            return { 
                hasFault: alarm !== null,
                alarmMessage: alarm ? "Fault detected" : "Normal operation",
                alarmDetails: alarm ? alarm.message : null,
                alarmTimestamp: alarm ? alarm.timestamp : null,
                floorName: floorName,
                mocoName: mocoName
            };
            
        } catch (err) {
            console.error(`Error checking status for ${mocoName} on ${floorName}:`, err);
            return { 
                hasFault: false, 
                alarmMessage: "Status check failed",
                alarmDetails: null,
                alarmTimestamp: null,
                floorName: floorName,
                mocoName: mocoName
            };
        }
    }

    function getFolderNames(parentPath) {
        return new Promise((resolve) => {
            baja.Ord.make(parentPath).get({ subscriber: sub })
                .then(parent => {
                    if (!parent) {
                        console.warn('Parent not found:', parentPath);
                        resolve([]);
                        return;
                    }
                    
                    const slots = parent.getSlots()
                        .properties()
                        .isComponent()
                        .toArray();
                    
                    const names = slots.map(slot => slot.getName());
                    console.log('Found folder names at', parentPath, ':', names);
                    resolve(names);
                })
                .catch(err => {
                    console.error('Error getting folder names from', parentPath, err);
                    resolve([]);
                });
        });
    }

    function fetchStatusData() {
        const basePath = 'station:|slot:/Drivers/somfy/maincontroller';
        const statusData = [];

        const floorNumbers = {};
        let nextFloorNumber = 1;

        console.log('Starting data fetch from:', basePath);

        return getFolderNames(basePath)
            .then(floorNames => {
                if (!floorNames || floorNames.length === 0) {
                    console.warn('No floors found at path:', basePath);
                    return [];
                }

                const floorPromises = floorNames.map(floorName => {
                    const floorPath = `${basePath}/${floorName}`;

                    if (!floorNumbers[floorName]) {
                        floorNumbers[floorName] = nextFloorNumber++;
                    }

                    return getFolderNames(floorPath)
                        .then(mocoNames => {
                            if (!mocoNames || mocoNames.length === 0) {
                                console.warn('No mocos found for floor:', floorName);
                                return;
                            }

                            const sortedMocoNames = [...mocoNames].sort((a, b) => {
                                return parseInt(a.replace('Moco', '')) - parseInt(b.replace('Moco', ''));
                            });
                            
                            console.log(`Sorted mocoNames for ${floorName}:`, sortedMocoNames);

                            const mocoPromises = sortedMocoNames.map((mocoName, index) => {
                                console.log(`Processing ${floorName} > ${mocoName}`);

                                const mocoPath = `${basePath}/${floorName}/${mocoName}`;

                                return checkAlarmStatus(mocoPath, mocoName, floorName).then(({ 
                                    hasFault, 
                                    alarmMessage, 
                                    alarmDetails, 
                                    alarmTimestamp 
                                }) => {
                                    const entry = {
                                        floor: floorName,
                                        moco: mocoName,
                                        alarmMessage: alarmMessage,
                                        mocoFault: hasFault ? "fault" : "No fault",
                                        alarmDetails: alarmDetails,
                                        alarmTimestamp: alarmTimestamp,
                                        id1: floorNumbers[floorName],
                                        id2: index + 1,
                                        floorPath: floorPath,
                                        mocoPath: mocoPath
                                    };

                                    statusData.push(entry);
                                    console.log(`Pushed to statusData for ${floorName}, ${mocoName}:`, entry);
                                });
                            });

                            return Promise.all(mocoPromises);
                        });
                });

                return Promise.all(floorPromises).then(() => statusData);
            })
            .catch(err => {
                console.error('Error in fetchStatusData:', err);
                return [];
            });
    }

//     let currentPage = 1;
// let motorsPerPage = getItemsPerPage(); // Initialize with current screen size
// let allData = [];
// let motorState = {};
// let totalPages;

// // Function to determine items per page based on screen size
// function getItemsPerPage() {
//   if (window.innerWidth >= 1920) return 8; // TV / very large screens
//   if (window.innerWidth >= 1600) return 8; // desktops
//   if (window.innerWidth >= 768) return 6;  // tablets
//   return 6; // mobiles
// }
let currentPage = 1;
let itemsPerPage = getItemsPerPage(); // Use consistent naming
let allData = [];
let motorState = {};
let totalPages;

// Function to determine items per page based on screen size
function getItemsPerPage() {
  const width = window.innerWidth;
  console.log('Window width:', width); // Debug log
  
  if (width >= 1920) return 16; // TV / very large screens
  if (width >= 1440) return 16; // desktops
  if (width >= 768) return 10;  // tablets
  return 6; // mobiles
}

// Update pagination when window is resized
function handleResize() {
  const newItemsPerPage = getItemsPerPage();
  
  // Only update if the items per page changed
  if (newItemsPerPage !== itemsPerPage) {
    itemsPerPage = newItemsPerPage;
    
    // Recalculate current page to maintain relative position
    const firstItemIndex = (currentPage - 1) * itemsPerPage;
    currentPage = Math.max(1, Math.floor(firstItemIndex / itemsPerPage) + 1);
    
    // Update the display
    if (allData.length > 0) {
      displayCards(allData); // Call displayCards, not displayMotorCards
    }
  }
}

window.addEventListener('resize', handleResize);

function displayCards(data) {
  allData = data;
  itemsPerPage = getItemsPerPage(); // Always get current items per page
  totalPages = Math.ceil(data.length / itemsPerPage);
  const cardsContainer = document.querySelector('.sensors-grid');
  
  if (!cardsContainer) {
    console.error('sensors-grid element not found!');
    return;
  }

  const start = (currentPage - 1) * itemsPerPage;
  const end = start + itemsPerPage;
  const currentPageData = data.slice(start, end);

  console.log(`Displaying ${currentPageData.length} items (page ${currentPage} of ${totalPages})`);
  console.log(`Screen width: ${window.innerWidth}, Items per page: ${itemsPerPage}`);

  cardsContainer.innerHTML = '';

  if (currentPageData.length === 0) {
    cardsContainer.innerHTML = '<div style="grid-column: 1/-1; text-align: center; padding: 2rem; color: #ef4444;">No motor controllers found</div>';
    return;
  }

  const floors = {};

  currentPageData.forEach(item => {
    if (!floors[item.floor]) {
      floors[item.floor] = [];
    }
    floors[item.floor].push(item);
  });

  const sortedFloorNames = Object.keys(floors).sort((a, b) => {
    return parseInt(a.replace('Floor', '')) - parseInt(b.replace('Floor', ''));
  });

  sortedFloorNames.forEach(floorName => {
    const sortedMotors = [...floors[floorName]].sort((a, b) => {
      const mocoA = parseInt(a.moco.replace('Moco', ''));
      const mocoB = parseInt(b.moco.replace('Moco', ''));
      return mocoA - mocoB;
    });

    sortedMotors.forEach(item => {
      console.log(`Processing Motor: Floor ${item.floor}, Moco ${item.moco}`);

      const card = document.createElement('article');
      card.classList.add('sensor-card');

      const isFault = item.mocoFault === 'fault';
      const statusIcon = isFault
        ? `<img src="https://localhost/ord?file:^rc/FinalFigmaDesigns/SensorDashboard/images/exclamation.png" alt="Fault Icon">`
        : `<img src="https://localhost/ord?file:^rc/FinalFigmaDesigns/SensorDashboard/images/check.png" alt="No Fault Icon">`;

      const formattedMoco = item.moco.replace(/(\D)(\d)/, '$1 $2');
      const formattedFloor = item.floor.replace(/(\D)(\d)/, '$1 $2');

      const alarmMessage = isFault
        ? (item.alarmDetails || 'Fault')
        : 'No Fault';

      const statusClass = isFault ? '' : 'status-ok';

      card.innerHTML = `
        <header class="card-header">
          ${statusIcon}
          <h2 class="card-title">${formattedFloor}</h2>
        </header>
        <p class="moco-label">${formattedMoco}</p>
        <div class="status-row">
          <span class="status-label">Status</span>
          <span class="status-value ${statusClass}">${alarmMessage}</span>
        </div>
      `;

      card.onclick = () => {
  localStorage.setItem('selectedMotorId', item.id1);
  localStorage.setItem('floorMocoId', item.id2);
  localStorage.setItem('floorPath', item.floorPath);
  localStorage.setItem('mocoPath', item.mocoPath);
  
  window.location.href = '/ord?file:^rc/FinalFigmaDesigns/ControlDashboard/index.html';
};

      cardsContainer.appendChild(card);
    });
  });

  updatePagination(data);
}

function updatePagination(data) {
  const pageNumberEl = document.querySelector('.page-number');
  const prevButton = document.querySelector('.pagination-arrow:first-of-type');
  const nextButton = document.querySelector('.pagination-arrow:last-of-type');
  const totalItems = data.length;

  if (pageNumberEl) {
    pageNumberEl.textContent = `Page ${currentPage} of ${totalPages}`;
  }

  if (prevButton) {
    prevButton.disabled = currentPage === 1;
    prevButton.style.opacity = currentPage === 1 ? '0.5' : '1';
    prevButton.style.cursor = currentPage === 1 ? 'not-allowed' : 'pointer';
    prevButton.onclick = () => {
      if (currentPage > 1) {
        currentPage--;
        displayCards(data);
      }
    };
  }

  if (nextButton) {
    const hasNext = currentPage < totalPages;
    nextButton.disabled = !hasNext;
    nextButton.style.opacity = !hasNext ? '0.5' : '1';
    nextButton.style.cursor = !hasNext ? 'not-allowed' : 'pointer';
    nextButton.onclick = () => {
      if (hasNext) {
        currentPage++;
        displayCards(data);
      }
    };
  }
}

console.log('Initializing application...');
fetchStatusData()
  .then(data => {
    allData = data;
    console.log('Total data items:', allData.length);
    console.log('Initial screen width:', window.innerWidth);
    console.log('Initial items per page:', getItemsPerPage());
    displayCards(allData);
  })
  .catch(error => {
    console.error('Initialization failed:', error);
    const container = document.querySelector('.sensors-grid');
    if (container) {
      container.innerHTML = '<div style="grid-column: 1/-1; text-align: center; padding: 2rem; color: #ef4444;">Failed to load motor data</div>';
    }
  });
// Update pagination when window is resized
// function handleResize() {
//   const newItemsPerPage = getItemsPerPage();
  
//   // Only update if the items per page changed
//   if (newItemsPerPage !== motorsPerPage) {
//     motorsPerPage = newItemsPerPage;
    
//     // Recalculate current page to maintain relative position
//     const firstItemIndex = (currentPage - 1) * motorsPerPage;
//     currentPage = Math.max(1, Math.floor(firstItemIndex / motorsPerPage) + 1);
    
//     // Update the display
//     displayCards();
//   }
// }

// window.addEventListener('resize', handleResize);

//     function displayCards(data) {
//       allData = data;
//         const itemsPerPage = getItemsPerPage();
//         // totalPages = Math.ceil(data.length / itemsPerPage);
//         const cardsContainer = document.querySelector('.sensors-grid');
        
//         if (!cardsContainer) {
//             console.error('sensors-grid element not found!');
//             return;
//         }

//         const start = (currentPage - 1) * itemsPerPage;
//         const end = start + itemsPerPage;
//         const currentPageData = data.slice(start, end);

//         cardsContainer.innerHTML = '';

//         if (currentPageData.length === 0) {
//             cardsContainer.innerHTML = '<div style="grid-column: 1/-1; text-align: center; padding: 2rem; color: #ef4444;">No motor controllers found</div>';
//             return;
//         }

//         const floors = {};

//         currentPageData.forEach(item => {
//             if (!floors[item.floor]) {
//                 floors[item.floor] = [];
//             }
//             floors[item.floor].push(item);
//         });

//         const sortedFloorNames = Object.keys(floors).sort((a, b) => {
//             return parseInt(a.replace('Floor', '')) - parseInt(b.replace('Floor', ''));
//         });

//         sortedFloorNames.forEach(floorName => {
//             const sortedMotors = [...floors[floorName]].sort((a, b) => {
//                 const mocoA = parseInt(a.moco.replace('Moco', ''));
//                 const mocoB = parseInt(b.moco.replace('Moco', ''));
//                 return mocoA - mocoB;
//             });

//             sortedMotors.forEach(item => {
//     console.log(`Processing Motor: Floor ${item.floor}, Moco ${item.moco}`);
//     console.log('Raw item data:', item);

//     const card = document.createElement('article');
//     card.classList.add('sensor-card');

//     const isFault = item.mocoFault === 'fault';
//     const statusIcon = isFault
//         ? `<img src="https://localhost/ord?file:^rc/FinalFigmaDesigns/SensorDashboard/images/exclamation.png" alt="Fault Icon">`
//         : `<img src="https://localhost/ord?file:^rc/FinalFigmaDesigns/SensorDashboard/images/check.png" alt="No Fault Icon">`;
    
//     console.log(`Status Icon HTML: ${statusIcon}`);

//     const formattedMoco = item.moco.replace(/(\D)(\d)/, '$1 $2');
//     const formattedFloor = item.floor.replace(/(\D)(\d)/, '$1 $2');

//     console.log(`Formatted Floor: ${formattedFloor}, Formatted Moco: ${formattedMoco}`);

//     const alarmMessage = isFault
//         ? (item.alarmDetails || 'Fault')
//         : 'No Fault';

//     const statusClass = isFault ? '' : 'status-ok';

//     card.innerHTML = `
//         <header class="card-header">
//             ${statusIcon}
//             <h2 class="card-title">${formattedFloor}</h2>
//         </header>
//         <p class="moco-label">${formattedMoco}</p>
//         <div class="status-row">
//             <span class="status-label">Status</span>
//             <span class="status-value ${statusClass}">${alarmMessage}</span>
//         </div>
//     `;

//     console.log('Card innerHTML set:', card.innerHTML);

//     card.onclick = () => {
//         // Store data in memory instead of localStorage
//         window.selectedMotorData = {
//             motorId: item.id1,
//             floorMocoId: item.id2,
//             floorPath: item.floorPath,
//             mocoPath: item.mocoPath
//         };

//         console.log('Navigating to control page with data:', window.selectedMotorData);

//         window.location.href = './newdesigncontrol.html';
//     };

//     cardsContainer.appendChild(card);
//     console.log('Card appended to container:', cardsContainer);
// });

//         });

//         updatePagination(data);
//     }
// function updatePagination(data) {
//     const pageNumberEl = document.querySelector('.page-number');
//     const prevButton = document.querySelector('.pagination-arrow:first-of-type');
//     const nextButton = document.querySelector('.pagination-arrow:last-of-type');
//     const itemsPerPage = getItemsPerPage();
//     const totalItems = data.length;

//     if (pageNumberEl) {
//         pageNumberEl.textContent = `Page ${currentPage}`;
//     }

//     if (prevButton) {
//         prevButton.disabled = currentPage === 1;
//         prevButton.style.opacity = currentPage === 1 ? '0.5' : '1';
//         prevButton.style.cursor = currentPage === 1 ? 'not-allowed' : 'pointer';
//         prevButton.onclick = () => {
//             if (currentPage > 1) {
//                 currentPage--;
//                 displayCards(data);
//             }
//         };
//     }

//     if (nextButton) {
//         const hasNext = currentPage * itemsPerPage < totalItems; // dynamically check
//         nextButton.disabled = !hasNext;
//         nextButton.style.opacity = !hasNext ? '0.5' : '1';
//         nextButton.style.cursor = !hasNext ? 'not-allowed' : 'pointer';
//         nextButton.onclick = () => {
//             if (hasNext) {
//                 currentPage++;
//                 displayCards(data);
//             }
//         };
//     }
// }

    // function updatePagination() {
    //     const pageNumberEl = document.querySelector('.page-number');
    //     const prevButton = document.querySelector('.pagination-arrow:first-of-type');
    //     const nextButton = document.querySelector('.pagination-arrow:last-of-type');

    //     if (pageNumberEl) {
    //         pageNumberEl.textContent = `Page ${currentPage}`;
    //     }

    //     if (prevButton) {
    //         prevButton.disabled = currentPage === 1;
    //         prevButton.style.opacity = currentPage === 1 ? '0.5' : '1';
    //         prevButton.style.cursor = currentPage === 1 ? 'not-allowed' : 'pointer';
    //         prevButton.onclick = () => {
    //             if (currentPage > 1) {
    //                 currentPage--;
    //                 displayCards(allData);
    //             }
    //         };
    //     }

    //     if (nextButton) {
    //         nextButton.disabled = currentPage === totalPages;
    //         nextButton.style.opacity = currentPage === totalPages ? '0.5' : '1';
    //         nextButton.style.cursor = currentPage === totalPages ? 'not-allowed' : 'pointer';
    //         nextButton.onclick = () => {
    //             if (currentPage < totalPages) {
    //                 currentPage++;
    //                 displayCards(allData);
    //             }
    //         };
    //     }
    // }

    // console.log('Initializing application...');
    // fetchStatusData()
    //     .then(data => {
    //         allData = data;
    //         console.log('Data to display:', allData);
    //         displayCards(allData);
    //     })
    //     .catch(error => {
    //         console.error('Initialization failed:', error);
    //         const container = document.querySelector('.sensors-grid');
    //         if (container) {
    //             container.innerHTML = '<div style="grid-column: 1/-1; text-align: center; padding: 2rem; color: #ef4444;">Failed to load motor data</div>';
    //         }
    //     });

    // Handle window resize for responsive pagination
    // Replace your current resize handler with this:
// let resizeTimeout;
// window.addEventListener('resize', () => {
//     // Debounce the resize event to improve performance
//     clearTimeout(resizeTimeout);
//     resizeTimeout = setTimeout(() => {
//         console.log('Window resized to:', window.innerWidth);
//         if (allData.length > 0) {
//             // Reset to page 1 when resizing to avoid empty pages
//             const newItemsPerPage = getItemsPerPage();
//             const newTotalPages = Math.ceil(allData.length / newItemsPerPage);
            
//             if (currentPage > newTotalPages) {
//                 currentPage = 1;
//             }
            
//             displayCards(allData);
//         }
//     }, 250); // Wait 250ms after resize finishes
// });
});