// There is currently no JavaScript code here.

// Pagination variables
let currentAlarmPage = 1;
let currentLogPage = 1;
const itemsPerPage = 12;
let alarmData = [];
let logData = [];

// DOM elements
const alarmGrid = document.getElementById('alarmGrid');
const paginationContainer = document.querySelector('.pagination');
const totalHistoriesSpan = document.querySelector('.section-title-history span');

// Store the last alarm count to detect new alarms
let lastAlarmCount = 0;

// ✅ Track ALL seen alarms across ALL fetches to prevent duplicates
let globalAlarmKeys = new Set();

// Initialize the dashboard
fetchAlarmData();

// ✅ Set up automatic refresh every 1 second
setInterval(fetchAlarmData, 1000);

function fetchAlarmData() {
    require(["baja!"], function (baja) {
        console.log("BajaScript is ready");

        var query = baja.Ord.make("local:|fox:|alarm:|bql:select *");
        console.log("Query created:", query.toString());

        query.get().then(function (table) {
            console.log("Query result received:", table);

            if (!table || typeof table.cursor !== "function") {
                console.error("Error: The result is not a valid table.");
                return;
            }

            const columns = table.getColumns();
            console.log("Columns extracted:", columns.map(col => col.getName()));

            console.log("Fetching alarm data...");

            let newAlarmData = [];
            let newLogData = [];

            return table.cursor({
                each: function () {
                    let alarmEntry = {};
                    let logEntry = {};
                    let msgText = "";
                    let timestamp = "";
                    let lastUpdate = "";
                    let ackState = "";

                    for (let i = 0; i < columns.length; i++) {
                        let columnName = columns[i].getName();
                        console.log("columnName " + columnName);
                        let cellData = this.get(columnName);

                        alarmEntry[columnName.toLowerCase()] = cellData;
                        logEntry[columnName.toLowerCase()] = cellData;

                        // Handle timestamp field (original alarm timestamp)
                        if (columnName.toLowerCase() === "timestamp") {
                            timestamp = cellData;
                        }
                        
                        // Handle lastupdate field (Baja timestamp object) - LAST UPDATED
                        if (columnName.toLowerCase() === "lastupdate") {
                            try {
                                // Check if it's a Baja timestamp object with $cEncStr
                                if (cellData && cellData.$cEncStr) {
                                    lastUpdate = cellData.$cEncStr;
                                } else if (cellData && cellData.$date) {
                                    // Build from date/time components
                                    const year = cellData.$date.$year || 0;
                                    const month = cellData.$date.$month || 0;
                                    const day = cellData.$date.$day || 0;
                                    const hour = cellData.$time ? cellData.$time.$hour || 0 : 0;
                                    const min = cellData.$time ? cellData.$time.$min || 0 : 0;
                                    const sec = cellData.$time ? cellData.$time.$sec || 0 : 0;
                                    const ms = cellData.$time ? cellData.$time.$ms || 0 : 0;
                                    
                                    // Create ISO string
                                    lastUpdate = new Date(year, month, day, hour, min, sec, ms).toISOString();
                                } else {
                                    lastUpdate = cellData; // Fallback
                                }
                            } catch (e) {
                                console.error("Error parsing lastupdate:", e);
                                lastUpdate = cellData; // Fallback
                            }
                        }
                        
                        // Capture ackState
                        if (columnName.toLowerCase() === "ackstate") {
                            ackState = String(cellData).toLowerCase();
                            alarmEntry.ackstate = ackState;
                        }

                        if (columnName === "alarmData") {
                            let match = String(cellData).match(/msgText=([^,]*)/);
                            msgText = match ? match[1] : "No message found";
                            alarmEntry.message = msgText;

                            if (msgText.toLowerCase().includes("error")) {
                                logEntry.error = msgText;
                                newLogData.push(logEntry);
                            }
                        }
                    }

                    // Process TIMESTAMP (Alarm Occurrence Time)
                    if (timestamp) {
                        try {
                            const date = new Date(timestamp);
                            alarmEntry.formattedTimestamp = date.toLocaleString();
                            alarmEntry.date = date.toLocaleDateString();
                            alarmEntry.time = date.toLocaleTimeString();
                            alarmEntry.timestamp = timestamp; // Store raw timestamp
                        } catch (e) {
                            console.error("Date parsing error for timestamp:", e);
                            alarmEntry.formattedTimestamp = "Invalid date";
                            alarmEntry.date = "N/A";
                            alarmEntry.time = "N/A";
                        }
                    } else {
                        alarmEntry.formattedTimestamp = "No timestamp";
                        alarmEntry.date = "N/A";
                        alarmEntry.time = "N/A";
                    }

                    // Process LAST UPDATE (Last Updated Time)
                    if (lastUpdate) {
                        try {
                            const lastUpdateDate = new Date(lastUpdate);
                            alarmEntry.formattedLastUpdate = lastUpdateDate.toLocaleString();
                            alarmEntry.lastUpdateDate = lastUpdateDate.toLocaleDateString();
                            alarmEntry.lastUpdateTime = lastUpdateDate.toLocaleTimeString();
                            alarmEntry.lastUpdate = lastUpdate; // Store raw lastUpdate
                        } catch (e) {
                            console.error("Date parsing error for lastUpdate:", e);
                            alarmEntry.formattedLastUpdate = "Invalid date";
                            alarmEntry.lastUpdateDate = "N/A";
                            alarmEntry.lastUpdateTime = "N/A";
                        }
                    } else {
                        alarmEntry.formattedLastUpdate = "No last update";
                        alarmEntry.lastUpdateDate = "N/A";
                        alarmEntry.lastUpdateTime = "N/A";
                    }

                    // Set default ackState if not found
                    if (!ackState) {
                        alarmEntry.ackstate = "unknown";
                    }

                    // ✅ SMART DUPLICATE DETECTION: Create unique key for each state change
                    const alarmKey = `${alarmEntry.source || 'unknown'}_${alarmEntry.message || ''}_${alarmEntry.ackstate}_${alarmEntry.lastUpdate}`;
                    
                    // ✅ Only add if this exact alarm state has NEVER been seen before
                    if (!globalAlarmKeys.has(alarmKey)) {
                        newAlarmData.push(alarmEntry);
                        globalAlarmKeys.add(alarmKey);
                        console.log("🆕 NEW alarm card added:", alarmKey);
                    } else {
                        console.log("⏭️  Skipped existing alarm:", alarmKey);
                    }
                },
                limit: 100
            }).then(function () {
                // ✅ Append only NEW alarms to existing data
                if (newAlarmData.length > 0) {
                    alarmData = [...alarmData, ...newAlarmData];
                    console.log(`✅ Added ${newAlarmData.length} new alarm cards`);
                    
                    // Optional: Sort by last update (newest first)
                    alarmData.sort((a, b) => new Date(b.lastUpdate || b.timestamp || 0) - new Date(a.lastUpdate || a.timestamp || 0));
                    
                    // Optional: Keep only recent alarms to prevent memory issues
                    if (alarmData.length > 200) {
                        console.log(`🧹 Trimming old alarms, keeping latest 200`);
                        
                        // Remove oldest alarms and their keys from globalAlarmKeys
                        const alarmsToRemove = alarmData.slice(0, alarmData.length - 200);
                        alarmsToRemove.forEach(alarm => {
                            const key = `${alarm.source || 'unknown'}_${alarm.message || ''}_${alarm.ackstate}_${alarm.lastUpdate}`;
                            globalAlarmKeys.delete(key);
                        });
                        
                        alarmData = alarmData.slice(-200);
                    }
                } else {
                    console.log("ℹ️  No new alarm cards found in this fetch");
                }
                
                logData = [...logData, ...newLogData];
                
                console.log(`📊 Total alarm cards: ${alarmData.length}, Global keys tracked: ${globalAlarmKeys.size}`);
            });
        }).then(function () {
            console.log("Data loaded successfully");
            console.log(`Total alarms: ${alarmData.length}, Error logs: ${logData.length}`);

            if (alarmData.length > lastAlarmCount) {
                console.log(`🆕 New alarms detected: ${alarmData.length - lastAlarmCount}`);
                lastAlarmCount = alarmData.length;
            }

            if (totalHistoriesSpan) totalHistoriesSpan.textContent = alarmData.length;

            displayAlarmCards();
        }).catch(function (error) {
            console.error("Error fetching alarm data:", error);
        });
    });
}

// ✅ Keep your existing displayAlarmCards function unchanged
function displayAlarmCards() {
    const totalPages = Math.ceil(alarmData.length / itemsPerPage);
    const start = (currentAlarmPage - 1) * itemsPerPage;
    const end = start + itemsPerPage;
    const currentPageData = alarmData.slice(start, end);
    
    alarmGrid.innerHTML = '';
    
    currentPageData.forEach((alarm, index) => {
        const card = document.createElement('div');
        card.className = 'card alarm-card';
        
        // Extract and format title from the alarm path
        let alarmTitle = 'Unknown Source';
        
        if (alarm.source || alarm.name || alarm.type) {
            const sourcePath = String(alarm.source || alarm.name || alarm.type || '');
            
            const pathParts = sourcePath.split('/').filter(part => 
                part && 
                !part.includes('local:') && 
                !part.includes('station:') && 
                !part.includes('slot:') && 
                !part.includes('Drivers') &&
                !part.includes('somfy') &&
                !part.includes('maincontroller') &&
                !part.toLowerCase().includes('alarm') &&
                !part.includes('Ext') &&
                !part.toLowerCase().includes('fault')
            );
            
            const formattedParts = pathParts.map(part => {
                return part
                    .replace(/_/g, ' ')
                    .replace(/([a-z])([A-Z])/g, '$1 $2')
                    .replace(/([a-zA-Z])(\d)/g, '$1 $2')
                    .split(' ')
                    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
                    .join(' ');
            });
            
            if (formattedParts.length > 0) {
                alarmTitle = formattedParts.join(' ');
            }
        }
        
        const isOffnormal = alarm.sourcestate && 
                          String(alarm.sourcestate).toLowerCase() === 'offnormal';
        const statusColor = isOffnormal ? 'color: red;' : '';
        
        const alarmOccurred = alarm.formattedTimestamp || 'No timestamp';
        const lastUpdated = alarm.formattedLastUpdate || 'No last update';
        
        const ackState = alarm.ackstate || 'unknown';
        const ackStateDisplay = formatAckState(ackState);
        const ackStateColor = getAckStateColor(ackState);
        
        card.innerHTML = `
            <h3 class="alarm-card__title">${alarmTitle}</h3>
            <p class="alarm-card__status" style="${statusColor}">${alarm.message || 'No message'}</p>
            <div class="alarm-card__details">
                <div class="alarm-card__timestamp-group">
                    <div class="alarm-card__timestamp-item">
                        <strong>Alarm:</strong> ${alarmOccurred}
                    </div>
                </div>
            </div>
            <div class="alarm-card__ackstate" style="color: ${ackStateColor}; font-weight: bold;">
                Status: ${ackStateDisplay}
            </div>
        `;
        
        alarmGrid.appendChild(card);
    });
    
    updatePagination(currentAlarmPage, totalPages);
}

                    // <div class="alarm-card__timestamp-item">
                    //     <strong>LastUp:</strong> ${lastUpdated}
                    // </div>
// ✅ Keep your existing helper functions
function formatAckState(ackState) {
    const stateMap = {
        'unacknowledged': 'Unacked',
        'unacked': 'Unacked',
        'acknowledged': 'Acked',
        'acked': 'Acked',
        'acknowledgedactive': 'Acked Active',
        'acknowledgedinactive': 'Acked Inactive',
        'normal': 'Normal',
        'offnormal': 'Off Normal',
        'unknown': 'Unknown'
    };
    
    return stateMap[ackState.toLowerCase()] || ackState.charAt(0).toUpperCase() + ackState.slice(1);
}

function getAckStateColor(ackState) {
    const state = ackState.toLowerCase();
    
    if (state === 'unacknowledged' || state === 'unacked' || state === 'offnormal') {
        return '#ff4444';
    } else if (state === 'acknowledged' || state === 'acked' || state === 'normal') {
        return '#00aa00';
    } else if (state === 'acknowledgedactive') {
        return '#ffaa00';
    } else {
        return '#666666';
    }
}

// ✅ Keep your existing updatePagination function
function updatePagination(currentPage, totalPages) {
    if (!paginationContainer) return;
    
    paginationContainer.innerHTML = '';

    // Previous button
    const prevButton = document.createElement('button');
    prevButton.className = 'pagination__btn';
    prevButton.innerHTML = '<img src="https://localhost/ord?file:^rc/FinalFigmaDesigns/LogDashbboard/images/355_654.svg" alt="Previous Page" class="pagination__icon--prev">';
    prevButton.disabled = currentPage === 1;
    if (currentPage === 1) {
        prevButton.style.opacity = '0.5';
        prevButton.style.cursor = 'not-allowed';
    }
    prevButton.addEventListener('click', () => {
        if (currentAlarmPage > 1) {
            currentAlarmPage--;
            displayAlarmCards();
        }
    });
    paginationContainer.appendChild(prevButton);

    // Page number
    const pageNumber = document.createElement('span');
    pageNumber.className = 'pagination__number';
    pageNumber.textContent = `Page ${currentPage}`;
    paginationContainer.appendChild(pageNumber);

    // Next button
    const nextButton = document.createElement('button');
    nextButton.className = 'pagination__btn';
    nextButton.innerHTML = '<img src="https://localhost/ord?file:^rc/FinalFigmaDesigns/LogDashbboard/images/355_657.svg" alt="Next Page">';
    nextButton.disabled = currentPage === totalPages;
    if (currentPage === totalPages) {
        nextButton.style.opacity = '0.5';
        nextButton.style.cursor = 'not-allowed';
    }
    nextButton.addEventListener('click', () => {
        if (currentAlarmPage < totalPages) {
            currentAlarmPage++;
            displayAlarmCards();
        }
    });
    paginationContainer.appendChild(nextButton);
}

// let alarmData = []; // Stores all alarm messages (history)
// let logData = [];   // Stores error logs
// let previousAlarmStates = new Map(); // Track previous states of alarms (sourceState + ackState)
// let processedChanges = new Set(); // Track which changes we've already added to history
// let isFirstLoad = true; // Track if this is the first data load

// // Pagination variables
// let currentAlarmPage = 1;
// let currentLogPage = 1;
// const itemsPerPage = 12;

// // DOM elements
// const alarmGrid = document.getElementById('alarmGrid');
// const paginationContainer = document.querySelector('.pagination');
// const totalHistoriesSpan = document.querySelector('.section-title-history span');

// // Initialize the dashboard
// fetchAlarmData();

// // Set up automatic refresh every 1 second
// setInterval(fetchAlarmData, 1000);

// function fetchAlarmData() {
//     require(["baja!"], function (baja) {
//         console.log("BajaScript is ready");

//         var query = baja.Ord.make("local:|fox:|alarm:|bql:select *");
//         console.log("Query created:", query.toString());

//         query.get().then(function (table) {
//             console.log("Query result received:", table);

//             if (!table || typeof table.cursor !== "function") {
//                 console.error("Error: The result is not a valid table.");
//                 return;
//             }

//             var columns = table.getColumns();
//             console.log("Columns extracted:", columns.map(col => col.getName()));

//             console.log("Fetching alarm data...");
//             let currentAlarms = []; // Current state of alarms from database
//             logData = [];
            
//             return table.cursor({
//                 each: function () {
//                     let alarmEntry = {};
//                     let logEntry = {};
//                     let msgText = "";
//                     let timestamp = "";
                    
//                     for (let columnIndex = 0; columnIndex < columns.length; columnIndex++) {
//                         let columnName = columns[columnIndex].getName();
//                         let cellData = this.get(columnName);
                        
//                         // Store all column data
//                         alarmEntry[columnName.toLowerCase()] = cellData;
//                         logEntry[columnName.toLowerCase()] = cellData;
                        
//                         // Get timestamp if available
//                         if (columnName.toLowerCase() === "timestamp") {
//                             timestamp = cellData;
//                         }
                        
//                         // Get ack state if available
//                         if (columnName.toLowerCase() === "ackstate") {
//                             alarmEntry.ackstate = cellData;
//                         }
                        
//                         // Get source state if available
//                         if (columnName.toLowerCase() === "sourcestate") {
//                             alarmEntry.sourcestate = cellData;
//                         }
                        
//                         if (columnName === "alarmData") {
//                             let cellDataStr = String(cellData);
                            
//                             // Extract "msgText" value
//                             let match = cellDataStr.match(/msgText=([^,]*)/);
//                             msgText = match ? match[1] : "No message found";
//                             alarmEntry.message = msgText;
                            
//                             // Add to logData if it's an error
//                             if (msgText.toLowerCase().includes("error")) {
//                                 logEntry.error = msgText;
//                                 logData.push(logEntry);
//                             }
//                         }
//                     }
                    
//                     // Format timestamp if available
//                     if (timestamp) {
//                         try {
//                             const date = new Date(timestamp);
//                             alarmEntry.formattedTimestamp = date.toLocaleString();
//                             alarmEntry.date = date.toLocaleDateString();
//                             alarmEntry.time = date.toLocaleTimeString();
//                             alarmEntry.timestamp = timestamp;
//                         } catch (e) {
//                             alarmEntry.formattedTimestamp = "Invalid date";
//                             alarmEntry.date = "N/A";
//                             alarmEntry.time = "N/A";
//                         }
//                     } else {
//                         alarmEntry.formattedTimestamp = "No timestamp";
//                         alarmEntry.date = "N/A";
//                         alarmEntry.time = "N/A";
//                     }
                    
//                     currentAlarms.push(alarmEntry);
//                 },
//                 limit: 100
//             }).then(function () {
//                 // Process current alarms to detect changes
//                 processAlarmChanges(currentAlarms);
//             });
//         }).then(function () {
//             console.log("Data loaded successfully");
//             console.log(`Total history entries: ${alarmData.length}, Error logs: ${logData.length}`);
            
//             // Sort data by timestamp (newest first) - current alarms will be on page 1
//             // Sort data by timestamp (newest first)
// // Sort data by timestamp (newest first)
// // 🟡 BEFORE SORTING
// console.log("🟡 Before sorting alarmData:");
// console.table(
//     alarmData.map((a, i) => ({
//         Index: i + 1,
//         Source: a.source || a.name || "N/A",
//         Message: a.message || "N/A",
//         ChangeType: a.changeType || (a.isNewAlarm ? "New Alarm" : "None"),
//         Timestamp: a.changeTimestamp || a.timestamp || "N/A"
//     }))
// );

// // 🔄 SORTING LOGIC
// console.log("🔄 Sorting alarm data by timestamp (newest first)...");
// alarmData.sort((a, b) => {
//                 return new Date(b.timestamp || 0) - new Date(a.timestamp || 0);
//             });
// console.log(`📊 Alarm data sorted. Total entries: ${alarmData.length}`);

// // 🟢 AFTER SORTING
// console.log("🟢 After sorting alarmData:");
// console.table(
//     alarmData.map((a, i) => ({
//         Index: i + 1,
//         Source: a.source || a.name || "N/A",
//         Message: a.message || "N/A",
//         ChangeType: a.changeType || (a.isNewAlarm ? "New Alarm" : "None"),
//         Timestamp: a.changeTimestamp || a.timestamp || "N/A"
//     }))
// );




            
//             logData.sort((a, b) => {
//                 return new Date(b.timestamp || 0) - new Date(a.timestamp || 0);
//             });
            
//             // Update total histories count
//             if (totalHistoriesSpan) {
//                 totalHistoriesSpan.textContent = alarmData.length;
//             }
            
//             // Display data with pagination
//             displayAlarmCards();
            
//         }).catch(function (error) {
//             console.error("Error fetching alarm data:", error);
//         });
//     });
// }

// // function processAlarmChanges(currentAlarms) {
// //     console.log(`Processing ${currentAlarms.length} current alarms...`);
// //     let newCardsAdded = 0;

// //     currentAlarms.forEach(alarm => {
// //         const alarmKey = alarm.uuid || alarm.source || alarm.name || JSON.stringify({
// //             source: alarm.source,
// //             message: alarm.message
// //         });

// //         const currentAckState = alarm.ackstate || 'unknown';
// //         const currentSourceState = alarm.sourcestate || 'unknown';
// //         const currentStateCombo = `${currentSourceState}|${currentAckState}`;

// //         // console.log(`\n🔍 Checking alarm: ${alarmKey}`);
// //         // console.log(`   Current State: ${currentStateCombo}`);

// //         if (previousAlarmStates.has(alarmKey)) {
// //             const previousStateCombo = previousAlarmStates.get(alarmKey);
// //             const [prevSourceState, prevAckState] = previousStateCombo.split('|');
// //             console.log(`   Previous State: ${previousStateCombo}`);

// //             const sourceStateChanged = prevSourceState !== currentSourceState;
// //             const ackStateChanged = prevAckState !== currentAckState;

// //             if (sourceStateChanged || ackStateChanged) {
// //                 console.log(`   ⚠️ Change detected for ${alarmKey}`);

// //                 const changeId = `${alarmKey}_${previousStateCombo}_to_${currentStateCombo}_${Date.now()}`;

// //                 if (!processedChanges.has(changeId)) {
// //                     let changeType = '';
// //                     if (sourceStateChanged && ackStateChanged) {
// //                         changeType = 'Both States Changed';
// //                     } else if (sourceStateChanged) {
// //                         changeType = 'Source State Changed';
// //                     } else {
// //                         changeType = 'Ack State Changed';
// //                     }

// //                     console.log(`   ✅ Adding state change (${changeType})`);

// //                     const stateChangeEntry = { ...alarm };
// //                     stateChangeEntry.changeTimestamp = new Date().toISOString();
// //                     stateChangeEntry.isStateChange = true;
// //                     stateChangeEntry.changeType = changeType;
// //                     stateChangeEntry.previousSourceState = prevSourceState;
// //                     stateChangeEntry.previousAckState = prevAckState;
// //                     stateChangeEntry.changeId = changeId;

// //                     alarmData.push(stateChangeEntry);
// //                     processedChanges.add(changeId);
// //                     newCardsAdded++;
// //                     previousAlarmStates.set(alarmKey, currentStateCombo);
// //                 } else {
// //                     // console.log(`   🔁 Duplicate change skipped for ${alarmKey}`);
// //                 }
// //             } else {
// //                 // console.log(`   No change detected for ${alarmKey}`);
// //             }
// //         } else {
// //             // console.log(`   🆕 New alarm detected: ${alarmKey}`);

// //             if (isFirstLoad) {
// //                 // console.log(`   (First load) Tracking without adding card.`);
// //                 previousAlarmStates.set(alarmKey, currentStateCombo);
// //             } else {
// //                 const newAlarmId = `new_${alarmKey}`;
// //                 if (!processedChanges.has(newAlarmId)) {
// //                     // console.log(`   ✅ Adding new alarm to history`);
// //                     const newAlarmEntry = { ...alarm };
// //                     newAlarmEntry.isNewAlarm = true;
// //                     newAlarmEntry.changeTimestamp = new Date().toISOString();
// //                     newAlarmEntry.changeId = newAlarmId;

// //                     alarmData.push(newAlarmEntry);
// //                     processedChanges.add(newAlarmId);
// //                     newCardsAdded++;
// //                     previousAlarmStates.set(alarmKey, currentStateCombo);
// //                 } else {
// //                     // console.log(`   🔁 Duplicate new alarm skipped: ${alarmKey}`);
// //                 }
// //             }
// //         }
// //     });

// //     if (isFirstLoad) {
// //         isFirstLoad = false;
// //         console.log(`✅ First load complete. Tracking ${previousAlarmStates.size} alarms.`);
// //     }

// //     if (newCardsAdded > 0) {
// //         console.log(`✅ Added ${newCardsAdded} new card(s) to history. Total entries: ${alarmData.length}`);
// //     } else {
// //         console.log('ℹ️ No changes detected - no new cards added');
// //     }
// // }

// function processAlarmChanges(currentAlarms) {
//     console.log(`Processing ${currentAlarms.length} current alarms...`);
//     let newCardsAdded = 0;

//     currentAlarms.forEach(alarm => {
//         const alarmKey = alarm.uuid || alarm.source || alarm.name || JSON.stringify({
//             source: alarm.source,
//             message: alarm.message
//         });

//         // Convert to string to avoid toLowerCase() errors
//         const currentAckState = String(alarm.ackstate || 'unknown');
//         const currentSourceState = String(alarm.sourcestate || 'unknown');
        
//         // Determine if alarm is acked or unacked
//         const isAcked = currentAckState.toLowerCase() === 'acked' || 
//                       currentAckState.toLowerCase() === 'normal';
//         const ackStatus = isAcked ? 'Acked' : 'Unacked';

//         console.log(`\n🔍 Checking alarm: ${alarmKey}`);
//         console.log(`   Current Source State: ${currentSourceState}`);
//         console.log(`   Current Ack State: ${currentAckState} (${ackStatus})`);

//         if (previousAlarmStates.has(alarmKey)) {
//             const previousStateCombo = previousAlarmStates.get(alarmKey);
//             const [prevSourceState, prevAckState] = previousStateCombo.split('|');
//             console.log(`   Previous Source State: ${prevSourceState}`);
//             console.log(`   Previous Ack State: ${prevAckState}`);

//             const sourceStateChanged = prevSourceState !== currentSourceState;

//             if (sourceStateChanged) {
//                 console.log(`   ⚠️ SOURCE STATE CHANGE detected for ${alarmKey}`);
//                 console.log(`   From: ${prevSourceState} to: ${currentSourceState}`);

//                 const changeId = `${alarmKey}_${prevSourceState}_to_${currentSourceState}_${Date.now()}`;

//                 if (!processedChanges.has(changeId)) {
//                     console.log(`   ✅ Adding source state change card`);

//                     const stateChangeEntry = { 
//                         ...alarm,
//                         changeTimestamp: new Date().toISOString(),
//                         isStateChange: true,
//                         changeType: 'Source State Changed',
//                         previousSourceState: prevSourceState,
//                         currentSourceState: currentSourceState,
//                         ackStatus: ackStatus,
//                         isAcked: isAcked,
//                         changeId: changeId
//                     };

//                     alarmData.push(stateChangeEntry);
//                     processedChanges.add(changeId);
//                     newCardsAdded++;
                    
//                     // Update previous state with current state
//                     previousAlarmStates.set(alarmKey, `${currentSourceState}|${currentAckState}`);
//                 } else {
//                     console.log(`   🔁 Duplicate source state change skipped for ${alarmKey}`);
//                 }
//             } else {
//                 // Source state didn't change, but update the ack state in tracking
//                 previousAlarmStates.set(alarmKey, `${currentSourceState}|${currentAckState}`);
//                 console.log(`   No source state change for ${alarmKey}`);
//             }
//         } else {
//             console.log(`   🆕 New alarm detected: ${alarmKey}`);

//             if (isFirstLoad) {
//                 console.log(`   (First load) Tracking without adding card.`);
//                 previousAlarmStates.set(alarmKey, `${currentSourceState}|${currentAckState}`);
//             } else {
//                 const newAlarmId = `new_${alarmKey}_${Date.now()}`;
//                 if (!processedChanges.has(newAlarmId)) {
//                     console.log(`   ✅ Adding new alarm to history`);
//                     const newAlarmEntry = { 
//                         ...alarm,
//                         isNewAlarm: true,
//                         changeTimestamp: new Date().toISOString(),
//                         ackStatus: ackStatus,
//                         isAcked: isAcked,
//                         changeId: newAlarmId
//                     };

//                     alarmData.push(newAlarmEntry);
//                     processedChanges.add(newAlarmId);
//                     newCardsAdded++;
//                     previousAlarmStates.set(alarmKey, `${currentSourceState}|${currentAckState}`);
//                 } else {
//                     console.log(`   🔁 Duplicate new alarm skipped: ${alarmKey}`);
//                 }
//             }
//         }
//     });

//     if (isFirstLoad) {
//         isFirstLoad = false;
//         console.log(`✅ First load complete. Tracking ${previousAlarmStates.size} alarms.`);
//     }

//     if (newCardsAdded > 0) {
//         console.log(`✅ Added ${newCardsAdded} new card(s) to history. Total entries: ${alarmData.length}`);
//     } else {
//         console.log('ℹ️ No source state changes detected - no new cards added');
//     }
// }
// // function displayAlarmCards() {
// //     const totalPages = Math.ceil(alarmData.length / itemsPerPage);
// //     const start = (currentAlarmPage - 1) * itemsPerPage;
// //     const end = start + itemsPerPage;
// //     const currentPageData = alarmData.slice(start, end);
    
// //     alarmGrid.innerHTML = '';
    
// //     currentPageData.forEach((alarm, index) => {
// //         const card = document.createElement('div');
// //         card.className = 'card alarm-card';
        
// //         // Add visual indicator based on card type
// //         if (alarm.isStateChange) {
// //             card.style.borderLeft = '4px solid #4CAF50'; // Green for state change
// //         } else if (alarm.isNewAlarm) {
// //             card.style.borderLeft = '4px solid #2196F3'; // Blue for new alarm
// //         }
        
// //         // Extract and format title from the alarm path
// //         let alarmTitle = 'Unknown Source';
        
// //         if (alarm.source || alarm.name || alarm.type) {
// //             // Get the source path and convert to string
// //             const sourcePath = String(alarm.source || alarm.name || alarm.type || '');
            
// //             // Split the path by / and get meaningful parts
// //             const pathParts = sourcePath.split('/').filter(part => 
// //                 part && 
// //                 !part.includes('local:') && 
// //                 !part.includes('station:') && 
// //                 !part.includes('slot:') && 
// //                 !part.includes('Drivers') &&
// //                 !part.includes('somfy') &&
// //                 !part.includes('maincontroller') &&
// //                 !part.toLowerCase().includes('alarm') &&
// //                 !part.includes('Ext') &&
// //                 !part.toLowerCase().includes('fault')
// //             );
            
// //             // Format each part: remove underscores, capitalize, add spaces before numbers
// //             const formattedParts = pathParts.map(part => {
// //                 return part
// //                     .replace(/_/g, ' ')  // Replace underscores with spaces
// //                     .replace(/([a-z])([A-Z])/g, '$1 $2')  // Add space before capital letters
// //                     .replace(/([a-zA-Z])(\d)/g, '$1 $2')  // Add space before numbers
// //                     .split(' ')
// //                     .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
// //                     .join(' ');
// //             });
            
// //             if (formattedParts.length > 0) {
// //                 alarmTitle = formattedParts.join(' ');
// //             }
// //         }
        
// //         // Check if sourcestate is offnormal
// //         const isOffnormal = alarm.sourcestate && 
// //                           String(alarm.sourcestate).toLowerCase() === 'offnormal';
// //         const statusColor = isOffnormal ? 'color: red;' : '';
        
// //         // Get acknowledgment state and source state
// //         const ackState = alarm.ackstate || 'N/A';
// //         const sourceState = alarm.sourcestate || 'N/A';
        
// //         // Add label based on card type
// //         let cardLabel = '';
// //         if (alarm.isStateChange) {
// //             cardLabel = ` <span style="color: #4CAF50; font-weight: normal;">(${alarm.changeType})</span>`;
// //         } else if (alarm.isNewAlarm) {
// //             cardLabel = ` <span style="color: #2196F3; font-weight: normal;">(New Alarm)</span>`;
// //         }
        
// //         card.innerHTML = `
// //             <h3 class="alarm-card__title">${alarmTitle}${cardLabel}</h3>
// //             <p class="alarm-card__status" style="${statusColor}">${alarm.message || 'No message'}</p>
// //             <div class="alarm-card__details">
// //                 <span>Date: ${alarm.date || 'N/A'}</span>
// //                 <span>Time: ${alarm.time || 'N/A'}</span>
// //                 <span>Source State: ${sourceState}</span>
// //                 <span>Ack State: ${ackState}</span>
// //             </div>
// //         `;
        
// //         alarmGrid.appendChild(card);
// //     });
    
// //     updatePagination(currentAlarmPage, totalPages);
// // }

// function displayAlarmCards() {
//     const totalPages = Math.ceil(alarmData.length / itemsPerPage);
//     const start = (currentAlarmPage - 1) * itemsPerPage;
//     const end = start + itemsPerPage;
//     const currentPageData = alarmData.slice(start, end);
    
//     alarmGrid.innerHTML = '';
    
//     currentPageData.forEach((alarm, index) => {
//         const card = document.createElement('div');
//         card.className = 'card alarm-card';
        
//         // Add visual indicator based on card type and ack status
//         if (alarm.isStateChange) {
//             card.style.borderLeft = '4px solid #4CAF50'; // Green for state change
//         } else if (alarm.isNewAlarm) {
//             card.style.borderLeft = '4px solid #2196F3'; // Blue for new alarm
//         }
        
//         // Add background color based on ack status
//         if (alarm.isAcked === false) {
//             card.style.backgroundColor = '#fff3f3'; // Light red for unacked
//         } else if (alarm.isAcked === true) {
//             card.style.backgroundColor = '#f3fff3'; // Light green for acked
//         }
        
//         // Extract and format title from the alarm path
//         let alarmTitle = 'Unknown Source';
        
//         if (alarm.source || alarm.name || alarm.type) {
//             const sourcePath = String(alarm.source || alarm.name || alarm.type || '');
//             const pathParts = sourcePath.split('/').filter(part => 
//                 part && 
//                 !part.includes('local:') && 
//                 !part.includes('station:') && 
//                 !part.includes('slot:') && 
//                 !part.includes('Drivers') &&
//                 !part.includes('somfy') &&
//                 !part.includes('maincontroller') &&
//                 !part.toLowerCase().includes('alarm') &&
//                 !part.includes('Ext') &&
//                 !part.toLowerCase().includes('fault')
//             );
            
//             const formattedParts = pathParts.map(part => {
//                 return part
//                     .replace(/_/g, ' ')
//                     .replace(/([a-z])([A-Z])/g, '$1 $2')
//                     .replace(/([a-zA-Z])(\d)/g, '$1 $2')
//                     .split(' ')
//                     .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
//                     .join(' ');
//             });
            
//             if (formattedParts.length > 0) {
//                 alarmTitle = formattedParts.join(' ');
//             }
//         }
        
//         // Check if sourcestate is offnormal
//         const isOffnormal = alarm.sourcestate && 
//                           String(alarm.sourcestate).toLowerCase() === 'offnormal';
//         const statusColor = isOffnormal ? 'color: red;' : '';
        
//         // Get acknowledgment state and source state
//         const ackState = alarm.ackstate || 'N/A';
//         const sourceState = alarm.sourcestate || 'N/A';
//         const ackStatus = alarm.ackStatus || (alarm.isAcked ? 'Acked' : 'Unacked');
        
//         // Add label based on card type
//         let cardLabel = '';
//         if (alarm.isStateChange) {
//             cardLabel = ` <span style="color: #4CAF50; font-weight: normal;">(Source State Changed: ${alarm.previousSourceState} → ${alarm.currentSourceState})</span>`;
//         } else if (alarm.isNewAlarm) {
//             cardLabel = ` <span style="color: #2196F3; font-weight: normal;">(New Alarm)</span>`;
//         }
        
//         // Ack status badge
//         const ackBadgeColor = alarm.isAcked ? '#4CAF50' : '#f44336';
//         const ackBadge = `<span style="background-color: ${ackBadgeColor}; color: white; padding: 2px 8px; border-radius: 12px; font-size: 12px; margin-left: 8px;">${ackStatus}</span>`;
        
//         card.innerHTML = `
//             <div style="display: flex; justify-content: space-between; align-items: center;">
//                 <h3 class="alarm-card__title">${alarmTitle}${cardLabel}</h3>
//                 ${ackBadge}
//             </div>
//             <p class="alarm-card__status" style="${statusColor}">${alarm.message || 'No message'}</p>
//             <div class="alarm-card__details">
//                 <span>Date: ${alarm.date || 'N/A'}</span>
//                 <span>Time: ${alarm.time || 'N/A'}</span>
//                 <span>Source State: ${sourceState}</span>
//                 <span>Ack State: ${ackState}</span>
//             </div>
//         `;
        
//         alarmGrid.appendChild(card);
//     });
    
//     updatePagination(currentAlarmPage, totalPages);
// }

// function updatePagination(currentPage, totalPages) {
//     if (!paginationContainer) return;
    
//     paginationContainer.innerHTML = '';

//     // Previous button
//     const prevButton = document.createElement('button');
//     prevButton.className = 'pagination__btn';
//     prevButton.innerHTML = '<img src="https://localhost/ord?file:^rc/FinalFigmaDesigns/LogDashbboard/images/355_654.svg" alt="Previous Page" class="pagination__icon--prev">';
//     prevButton.disabled = currentPage === 1;
//     if (currentPage === 1) {
//         prevButton.style.opacity = '0.5';
//         prevButton.style.cursor = 'not-allowed';
//     }
//     prevButton.addEventListener('click', () => {
//         if (currentAlarmPage > 1) {
//             currentAlarmPage--;
//             displayAlarmCards();
//         }
//     });
//     paginationContainer.appendChild(prevButton);

//     // Page number
//     const pageNumber = document.createElement('span');
//     pageNumber.className = 'pagination__number';
//     pageNumber.textContent = `Page ${currentPage}`;
//     paginationContainer.appendChild(pageNumber);

//     // Next button
//     const nextButton = document.createElement('button');
//     nextButton.className = 'pagination__btn';
//     nextButton.innerHTML = '<img src="https://localhost/ord?file:^rc/FinalFigmaDesigns/LogDashbboard/images/355_657.svg" alt="Next Page">';
//     nextButton.disabled = currentPage === totalPages;
//     if (currentPage === totalPages) {
//         nextButton.style.opacity = '0.5';
//         nextButton.style.cursor = 'not-allowed';
//     }
//     nextButton.addEventListener('click', () => {
//         if (currentAlarmPage < totalPages) {
//             currentAlarmPage++;
//             displayAlarmCards();
//         }
//     });
//     paginationContainer.appendChild(nextButton);
// }

// let alarmData = []; // Stores all alarm messages
// let logData = [];   // Stores error logs

// // Pagination variables
// let currentAlarmPage = 1;
// let currentLogPage = 1;
// const itemsPerPage = 12;

// // DOM elements
// const alarmGrid = document.getElementById('alarmGrid');
// const paginationContainer = document.querySelector('.pagination');
// const totalHistoriesSpan = document.querySelector('.section-title-history span');

// // Store the last alarm count to detect new alarms
// let lastAlarmCount = 0;

// // Initialize the dashboard
// fetchAlarmData();

// // Set up automatic refresh every 1 second
// setInterval(fetchAlarmData, 1000);

// function fetchAlarmData() {
//     require(["baja!"], function (baja) {
//         console.log("BajaScript is ready");

//         var query = baja.Ord.make("local:|fox:|alarm:|bql:select *");
//         console.log("Query created:", query.toString());

//         query.get().then(function (table) {
//             console.log("Query result received:", table);

//             if (!table || typeof table.cursor !== "function") {
//                 console.error("Error: The result is not a valid table.");
//                 return;
//             }

//             var columns = table.getColumns();
//             console.log("Columns extracted:", columns.map(col => col.getName()));

//             console.log("Fetching alarm data...");
//             let newAlarmData = [];
//             logData = [];
            
//             return table.cursor({
//                 each: function () {
//                     let alarmEntry = {};
//                     let logEntry = {};
//                     let msgText = "";
//                     let timestamp = "";
                    
//                     for (let columnIndex = 0; columnIndex < columns.length; columnIndex++) {
//                         let columnName = columns[columnIndex].getName();
//                         let cellData = this.get(columnName);
                        
//                         // Store all column data
//                         alarmEntry[columnName.toLowerCase()] = cellData;
//                         logEntry[columnName.toLowerCase()] = cellData;
                        
//                         // Get timestamp if available
//                         if (columnName.toLowerCase() === "timestamp") {
//                             timestamp = cellData;
//                         }
                        
//                         if (columnName === "alarmData") {
//                             let cellDataStr = String(cellData);
                            
//                             // Extract "msgText" value
//                             let match = cellDataStr.match(/msgText=([^,]*)/);
//                             msgText = match ? match[1] : "No message found";
//                             alarmEntry.message = msgText;
                            
//                             // Add to logData if it's an error
//                             if (msgText.toLowerCase().includes("error")) {
//                                 logEntry.error = msgText;
//                                 logData.push(logEntry);
//                             }
//                         }
//                     }
                    
//                     // Format timestamp if available
//                     if (timestamp) {
//                         try {
//                             const date = new Date(timestamp);
//                             alarmEntry.formattedTimestamp = date.toLocaleString();
//                             alarmEntry.date = date.toLocaleDateString();
//                             alarmEntry.time = date.toLocaleTimeString();
//                         } catch (e) {
//                             alarmEntry.formattedTimestamp = "Invalid date";
//                             alarmEntry.date = "N/A";
//                             alarmEntry.time = "N/A";
//                         }
//                     } else {
//                         alarmEntry.formattedTimestamp = "No timestamp";
//                         alarmEntry.date = "N/A";
//                         alarmEntry.time = "N/A";
//                     }
                    
//                     newAlarmData.push(alarmEntry);
//                 },
//                 limit: 100
//             }).then(function () {
//                 // Update alarmData with new data
//                 alarmData = newAlarmData;
//             });
//         }).then(function () {
//             console.log("Data loaded successfully");
//             console.log(`Total alarms: ${alarmData.length}, Error logs: ${logData.length}`);
            
//             // Sort data by timestamp (newest first)
//             alarmData.sort((a, b) => {
//                 return new Date(b.timestamp || 0) - new Date(a.timestamp || 0);
//             });
            
//             logData.sort((a, b) => {
//                 return new Date(b.timestamp || 0) - new Date(a.timestamp || 0);
//             });
            
//             // Check if new alarms were added
//             if (alarmData.length > lastAlarmCount) {
//                 console.log(`New alarms detected: ${alarmData.length - lastAlarmCount} new alarm(s)`);
//                 lastAlarmCount = alarmData.length;
//             }
            
//             // Update total histories count
//             if (totalHistoriesSpan) {
//                 totalHistoriesSpan.textContent = alarmData.length;
//             }
            
//             // Display data with pagination
//             displayAlarmCards();
            
//         }).catch(function (error) {
//             console.error("Error fetching alarm data:", error);
//         });
//     });
// }

// function displayAlarmCards() {
//     const totalPages = Math.ceil(alarmData.length / itemsPerPage);
//     const start = (currentAlarmPage - 1) * itemsPerPage;
//     const end = start + itemsPerPage;
//     const currentPageData = alarmData.slice(start, end);
    
//     alarmGrid.innerHTML = '';
    
//     currentPageData.forEach((alarm, index) => {
//         const card = document.createElement('div');
//         card.className = 'card alarm-card';
        
//         // Extract and format title from the alarm path
//         let alarmTitle = 'Unknown Source';
        
//         if (alarm.source || alarm.name || alarm.type) {
//             // Get the source path and convert to string
//             const sourcePath = String(alarm.source || alarm.name || alarm.type || '');
            
//             // Split the path by / and get meaningful parts
//             const pathParts = sourcePath.split('/').filter(part => 
//                 part && 
//                 !part.includes('local:') && 
//                 !part.includes('station:') && 
//                 !part.includes('slot:') && 
//                 !part.includes('Drivers') &&
//                 !part.includes('somfy') &&
//                 !part.includes('maincontroller') &&
//                 !part.toLowerCase().includes('alarm') &&
//                 !part.includes('Ext') &&
//                 !part.toLowerCase().includes('fault')
//             );
            
//             // Format each part: remove underscores, capitalize, add spaces before numbers
//             const formattedParts = pathParts.map(part => {
//                 return part
//                     .replace(/_/g, ' ')  // Replace underscores with spaces
//                     .replace(/([a-z])([A-Z])/g, '$1 $2')  // Add space before capital letters
//                     .replace(/([a-zA-Z])(\d)/g, '$1 $2')  // Add space before numbers
//                     .split(' ')
//                     .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
//                     .join(' ');
//             });
            
//             if (formattedParts.length > 0) {
//                 alarmTitle = formattedParts.join(' ');
//             }
//         }
        
//         // Check if sourcestate is offnormal
//         const isOffnormal = alarm.sourcestate && 
//                           String(alarm.sourcestate).toLowerCase() === 'offnormal';
//         const statusColor = isOffnormal ? 'color: red;' : '';
        
//         card.innerHTML = `
//             <h3 class="alarm-card__title">${alarmTitle}</h3>
//             <p class="alarm-card__status" style="${statusColor}">${alarm.message || 'No message'}</p>
//             <div class="alarm-card__details">
//                 <span>Date: ${alarm.date || 'N/A'}</span>
//                 <span>Time: ${alarm.time || 'N/A'}</span>
//             </div>
//         `;
        
//         alarmGrid.appendChild(card);
//     });
    
//     updatePagination(currentAlarmPage, totalPages);
// }

// function updatePagination(currentPage, totalPages) {
//     if (!paginationContainer) return;
    
//     paginationContainer.innerHTML = '';

//     // Previous button
//     const prevButton = document.createElement('button');
//     prevButton.className = 'pagination__btn';
//     prevButton.innerHTML = '<img src="https://localhost/ord?file:^rc/FinalFigmaDesigns/LogDashbboard/images/355_654.svg" alt="Previous Page" class="pagination__icon--prev">';
//     prevButton.disabled = currentPage === 1;
//     if (currentPage === 1) {
//         prevButton.style.opacity = '0.5';
//         prevButton.style.cursor = 'not-allowed';
//     }
//     prevButton.addEventListener('click', () => {
//         if (currentAlarmPage > 1) {
//             currentAlarmPage--;
//             displayAlarmCards();
//         }
//     });
//     paginationContainer.appendChild(prevButton);

//     // Page number
//     const pageNumber = document.createElement('span');
//     pageNumber.className = 'pagination__number';
//     pageNumber.textContent = `Page ${currentPage}`;
//     paginationContainer.appendChild(pageNumber);

//     // Next button
//     const nextButton = document.createElement('button');
//     nextButton.className = 'pagination__btn';
//     nextButton.innerHTML = '<img src="https://localhost/ord?file:^rc/FinalFigmaDesigns/LogDashbboard/images/355_657.svg" alt="Next Page">';
//     nextButton.disabled = currentPage === totalPages;
//     if (currentPage === totalPages) {
//         nextButton.style.opacity = '0.5';
//         nextButton.style.cursor = 'not-allowed';
//     }
//     nextButton.addEventListener('click', () => {
//         if (currentAlarmPage < totalPages) {
//             currentAlarmPage++;
//             displayAlarmCards();
//         }
//     });
//     paginationContainer.appendChild(nextButton);
// }

// // Global variables
// let alarmData = []; // Stores all alarm messages
// let logData = [];   // Stores error logs

// // Pagination variables
// let currentAlarmPage = 1;
// let currentLogPage = 1;
// const itemsPerPage = 12;

// // DOM elements
// const alarmGrid = document.getElementById('alarmGrid');
// const paginationContainer = document.querySelector('.pagination');
// const totalHistoriesSpan = document.querySelector('.section-title-history span');

// // Initialize the dashboard
// fetchAlarmData();

// function fetchAlarmData() {
//     require(["baja!"], function (baja) {
//         console.log("BajaScript is ready");

//         var query = baja.Ord.make("local:|fox:|alarm:|bql:select *");
//         console.log("Query created:", query.toString());

//         query.get().then(function (table) {
//             console.log("Query result received:", table);

//             if (!table || typeof table.cursor !== "function") {
//                 console.error("Error: The result is not a valid table.");
//                 return;
//             }

//             var columns = table.getColumns();
//             console.log("Columns extracted:", columns.map(col => col.getName()));

//             console.log("Fetching alarm data...");
//             alarmData = [];
//             logData = [];
            
//             return table.cursor({
//                 each: function () {
//                     let alarmEntry = {};
//                     let logEntry = {};
//                     let msgText = "";
//                     let timestamp = "";
                    
//                     for (let columnIndex = 0; columnIndex < columns.length; columnIndex++) {
//                         let columnName = columns[columnIndex].getName();
//                         let cellData = this.get(columnName);
                        
//                         // Store all column data
//                         alarmEntry[columnName.toLowerCase()] = cellData;
//                         logEntry[columnName.toLowerCase()] = cellData;
                        
//                         // Get timestamp if available
//                         if (columnName.toLowerCase() === "timestamp") {
//                             timestamp = cellData;
//                         }
                        
//                         if (columnName === "alarmData") {
//                             let cellDataStr = String(cellData);
                            
//                             // Extract "msgText" value
//                             let match = cellDataStr.match(/msgText=([^,]*)/);
//                             msgText = match ? match[1] : "No message found";
//                             alarmEntry.message = msgText;
                            
//                             // Add to logData if it's an error
//                             if (msgText.toLowerCase().includes("error")) {
//                                 logEntry.error = msgText;
//                                 logData.push(logEntry);
//                             }
//                         }
//                     }
                    
//                     // Format timestamp if available
//                     if (timestamp) {
//                         try {
//                             const date = new Date(timestamp);
//                             alarmEntry.formattedTimestamp = date.toLocaleString();
//                             alarmEntry.date = date.toLocaleDateString();
//                             alarmEntry.time = date.toLocaleTimeString();
//                         } catch (e) {
//                             alarmEntry.formattedTimestamp = "Invalid date";
//                             alarmEntry.date = "N/A";
//                             alarmEntry.time = "N/A";
//                         }
//                     } else {
//                         alarmEntry.formattedTimestamp = "No timestamp";
//                         alarmEntry.date = "N/A";
//                         alarmEntry.time = "N/A";
//                     }
                    
//                     alarmData.push(alarmEntry);
//                 },
//                 limit: 100
//             });
//         }).then(function () {
//             console.log("Data loaded successfully");
//             console.log(`Total alarms: ${alarmData.length}, Error logs: ${logData.length}`);
            
//             // Sort data by timestamp (newest first)
//             alarmData.sort((a, b) => {
//                 return new Date(b.timestamp || 0) - new Date(a.timestamp || 0);
//             });
            
//             logData.sort((a, b) => {
//                 return new Date(b.timestamp || 0) - new Date(a.timestamp || 0);
//             });
            
//             // Update total histories count
//             if (totalHistoriesSpan) {
//                 totalHistoriesSpan.textContent = alarmData.length;
//             }
            
//             // Display data with pagination
//             displayAlarmCards();
            
//         }).catch(function (error) {
//             console.error("Error fetching alarm data:", error);
//         });
//     });
// }

// // function displayAlarmCards() {
// //     const totalPages = Math.ceil(alarmData.length / itemsPerPage);
// //     const start = (currentAlarmPage - 1) * itemsPerPage;
// //     const end = start + itemsPerPage;
// //     const currentPageData = alarmData.slice(start, end);
    
// //     alarmGrid.innerHTML = '';
    
// //     currentPageData.forEach((alarm, index) => {
// //         const card = document.createElement('div');
// //         card.className = 'card alarm-card';
        
// //         // Extract and format title from the alarm path
// //         let alarmTitle = 'Unknown Source';
        
// //         if (alarm.source || alarm.name || alarm.type) {
// //             // Get the source path and convert to string
// //             const sourcePath = String(alarm.source || alarm.name || alarm.type || '');
// //             console.log('sourcePath', sourcePath);
            
// //             // Split the path by / and get meaningful parts
// //             const pathParts = sourcePath.split('/').filter(part => 
// //                 part && 
// //                 !part.includes('local:') && 
// //                 !part.includes('station:') && 
// //                 !part.includes('slot:') && 
// //                 !part.includes('Drivers') &&
// //                 !part.includes('somfy') &&
// //                 !part.includes('maincontroller') &&
// //                 !part.toLowerCase().includes('alarm') &&
// //                 !part.includes('Ext') &&
// //                 !part.toLowerCase().includes('fault')
// //             );
            
// //             // Format each part: remove underscores, capitalize, add spaces before numbers
// //             const formattedParts = pathParts.map(part => {
// //                 return part
// //                     .replace(/_/g, ' ')  // Replace underscores with spaces
// //                     .replace(/([a-z])([A-Z])/g, '$1 $2')  // Add space before capital letters
// //                     .replace(/([a-zA-Z])(\d)/g, '$1 $2')  // Add space before numbers
// //                     .split(' ')
// //                     .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
// //                     .join(' ');
// //             });
            
// //             if (formattedParts.length > 0) {
// //                 alarmTitle = formattedParts.join(' ');
// //             }
// //         }
        
// //         // Check if alarm is acknowledged
// //         const isAcknowledged = alarm.ackstate === true || alarm.ackstate === 'true' || 
// //                               alarm.acknowledged === true || alarm.acknowledged === 'true';
// //         const statusColor = isAcknowledged ? '' : 'color: red;';
        
// //         card.innerHTML = `
// //             <h3 class="alarm-card__title">${alarmTitle}</h3>
// //             <p class="alarm-card__status" style="${statusColor}">${alarm.message || 'No message'}</p>
// //             <div class="alarm-card__details">
// //                 <span>Date: ${alarm.date || 'N/A'}</span>
// //                 <span>Time: ${alarm.time || 'N/A'}</span>
// //             </div>
// //         `;
        
// //         alarmGrid.appendChild(card);
// //     });
    
// //     updatePagination(currentAlarmPage, totalPages);
// // }

// function displayAlarmCards() {
//     const totalPages = Math.ceil(alarmData.length / itemsPerPage);
//     const start = (currentAlarmPage - 1) * itemsPerPage;
//     const end = start + itemsPerPage;
//     const currentPageData = alarmData.slice(start, end);
    
//     alarmGrid.innerHTML = '';
    
//     currentPageData.forEach((alarm, index) => {
//         const card = document.createElement('div');
//         card.className = 'card alarm-card';
        
//         // Extract and format title from the alarm path
//         let alarmTitle = 'Unknown Source';
        
//         if (alarm.source || alarm.name || alarm.type) {
//             // Get the source path and convert to string
//             const sourcePath = String(alarm.source || alarm.name || alarm.type || '');
//             console.log('sourcePath', sourcePath);
            
//             // Split the path by / and get meaningful parts
//             const pathParts = sourcePath.split('/').filter(part => 
//                 part && 
//                 !part.includes('local:') && 
//                 !part.includes('station:') && 
//                 !part.includes('slot:') && 
//                 !part.includes('Drivers') &&
//                 !part.includes('somfy') &&
//                 !part.includes('maincontroller') &&
//                 !part.toLowerCase().includes('alarm') &&
//                 !part.includes('Ext') &&
//                 !part.toLowerCase().includes('fault')
//             );
            
//             // Format each part: remove underscores, capitalize, add spaces before numbers
//             const formattedParts = pathParts.map(part => {
//                 return part
//                     .replace(/_/g, ' ')  // Replace underscores with spaces
//                     .replace(/([a-z])([A-Z])/g, '$1 $2')  // Add space before capital letters
//                     .replace(/([a-zA-Z])(\d)/g, '$1 $2')  // Add space before numbers
//                     .split(' ')
//                     .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
//                     .join(' ');
//             });
            
//             if (formattedParts.length > 0) {
//                 alarmTitle = formattedParts.join(' ');
//             }
//         }
        
//         // Check if sourcestate is offnormal
//         const isOffnormal = alarm.sourcestate && 
//                           String(alarm.sourcestate).toLowerCase() === 'offnormal';
//         const statusColor = isOffnormal ? 'color: red;' : '';
        
//         card.innerHTML = `
//             <h3 class="alarm-card__title">${alarmTitle}</h3>
//             <p class="alarm-card__status" style="${statusColor}">${alarm.message || 'No message'}</p>
//             <div class="alarm-card__details">
//                 <span>Date: ${alarm.date || 'N/A'}</span>
//                 <span>Time: ${alarm.time || 'N/A'}</span>
//             </div>
//         `;
        
//         alarmGrid.appendChild(card);
//     });
    
//     updatePagination(currentAlarmPage, totalPages);
// }

// function updatePagination(currentPage, totalPages) {
//     if (!paginationContainer) return;
    
//     paginationContainer.innerHTML = '';

//     // Previous button
//     const prevButton = document.createElement('button');
//     prevButton.className = 'pagination__btn';
//     prevButton.innerHTML = '<img src="https://localhost/ord?file:^rc/FinalFigmaDesigns/LogDashbboard/images/355_654.svg" alt="Previous Page" class="pagination__icon--prev">';
//     prevButton.disabled = currentPage === 1;
//     if (currentPage === 1) {
//         prevButton.style.opacity = '0.5';
//         prevButton.style.cursor = 'not-allowed';
//     }
//     prevButton.addEventListener('click', () => {
//         if (currentAlarmPage > 1) {
//             currentAlarmPage--;
//             displayAlarmCards();
//         }
//     });
//     paginationContainer.appendChild(prevButton);

//     // Page number
//     const pageNumber = document.createElement('span');
//     pageNumber.className = 'pagination__number';
//     pageNumber.textContent = `Page ${currentPage}`;
//     paginationContainer.appendChild(pageNumber);

//     // Next button
//     const nextButton = document.createElement('button');
//     nextButton.className = 'pagination__btn';
//     nextButton.innerHTML = '<img src="https://localhost/ord?file:^rc/FinalFigmaDesigns/LogDashbboard/images/355_657.svg" alt="Next Page">';
//     nextButton.disabled = currentPage === totalPages;
//     if (currentPage === totalPages) {
//         nextButton.style.opacity = '0.5';
//         nextButton.style.cursor = 'not-allowed';
//     }
//     nextButton.addEventListener('click', () => {
//         if (currentAlarmPage < totalPages) {
//             currentAlarmPage++;
//             displayAlarmCards();
//         }
//     });
//     paginationContainer.appendChild(nextButton);
// }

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
  
  // Paths for energy data
  const energyPaths = {
    consumed: 'station:|slot:/Drivers/somfy/energy/energyconsumed',
    saved: 'station:|slot:/Drivers/somfy/energy/energysaved'
  };
  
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
  
  // Function to update energy values in the UI
  async function updateEnergyValues() {
    try {
      // Get energy consumed value
      const consumedValue = await getPointValue(energyPaths.consumed);
      if (consumedValue !== null) {
        const consumedElement = document.querySelector('.summary-cards .summary-card:nth-child(1) .card__value');
        if (consumedElement) {
          consumedElement.textContent = `${consumedValue} kWh`;
        }
      }
      
      // Get energy saved value
      const savedValue = await getPointValue(energyPaths.saved);
      if (savedValue !== null) {
        const savedElement = document.querySelector('.summary-cards .summary-card:nth-child(2) .card__value');
        if (savedElement) {
          savedElement.textContent = `${savedValue} kWh`;
        }
      }
    } catch (error) {
      console.error('Error updating energy values:', error);
    }
  }
  
  // Initialize - update values when page loads
  updateEnergyValues();
  
  // Optional: Update values periodically (every 30 seconds)
  setInterval(updateEnergyValues, 30000);
});