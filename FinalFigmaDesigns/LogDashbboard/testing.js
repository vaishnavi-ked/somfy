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

// Track ALL seen alarms across ALL fetches to prevent duplicates
let globalAlarmKeys = new Set();

// Initialize the dashboard
fetchAlarmData();

// Set up automatic refresh every 1 second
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
                    let ackTime = null; // Initialize as null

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
                        
                        // Handle lastupdate field (Baja timestamp object)
                        if (columnName.toLowerCase() === "lastupdate") {
                            try {
                                if (cellData && cellData.$cEncStr) {
                                    lastUpdate = cellData.$cEncStr;
                                } else if (cellData && cellData.$date) {
                                    const year = cellData.$date.$year || 0;
                                    const month = cellData.$date.$month || 0;
                                    const day = cellData.$date.$day || 0;
                                    const hour = cellData.$time ? cellData.$time.$hour || 0 : 0;
                                    const min = cellData.$time ? cellData.$time.$min || 0 : 0;
                                    const sec = cellData.$time ? cellData.$time.$sec || 0 : 0;
                                    const ms = cellData.$time ? cellData.$time.$ms || 0 : 0;
                                    
                                    lastUpdate = new Date(year, month, day, hour, min, sec, ms).toISOString();
                                } else {
                                    lastUpdate = cellData;
                                }
                            } catch (e) {
                                console.error("Error parsing lastupdate:", e);
                                lastUpdate = cellData;
                            }
                        }
                        
                        // Capture ackState
                        if (columnName.toLowerCase() === "ackstate") {
                            ackState = String(cellData).toLowerCase();
                            alarmEntry.ackstate = ackState;
                        }
                        
                        // Capture ackTime (acknowledgment timestamp) - FIXED VERSION
                        if (columnName.toLowerCase() === "acktime") {
                            try {
                                // Check if cellData is null, undefined, or empty string
                                if (cellData === null || cellData === undefined || cellData === "") {
                                    ackTime = null;
                                    console.log("ackTime is null/empty - alarm not acknowledged");
                                } else if (cellData && cellData.$cEncStr) {
                                    ackTime = cellData.$cEncStr;
                                } else if (cellData && cellData.$date) {
                                    const year = cellData.$date.$year || 0;
                                    const month = cellData.$date.$month || 0;
                                    const day = cellData.$date.$day || 0;
                                    const hour = cellData.$time ? cellData.$time.$hour || 0 : 0;
                                    const min = cellData.$time ? cellData.$time.$min || 0 : 0;
                                    const sec = cellData.$time ? cellData.$time.$sec || 0 : 0;
                                    const ms = cellData.$time ? cellData.$time.$ms || 0 : 0;
                                    
                                    // Only create date if we have valid year/month/day
                                    if (year > 0 && month >= 0 && day > 0) {
                                        ackTime = new Date(year, month, day, hour, min, sec, ms).toISOString();
                                    } else {
                                        ackTime = null;
                                    }
                                } else {
                                    // For any other non-null value, try to parse it
                                    const parsedDate = new Date(cellData);
                                    // Check if the parsed date is valid and not the epoch
                                    if (!isNaN(parsedDate.getTime()) && parsedDate.getTime() > 0) {
                                        ackTime = parsedDate.toISOString();
                                    } else {
                                        ackTime = null;
                                    }
                                }
                            } catch (e) {
                                console.error("Error parsing ackTime:", e);
                                ackTime = null;
                            }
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
                            alarmEntry.timestamp = timestamp;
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

                    // Process LAST UPDATE
                    if (lastUpdate) {
                        try {
                            const lastUpdateDate = new Date(lastUpdate);
                            alarmEntry.formattedLastUpdate = lastUpdateDate.toLocaleString();
                            alarmEntry.lastUpdateDate = lastUpdateDate.toLocaleDateString();
                            alarmEntry.lastUpdateTime = lastUpdateDate.toLocaleTimeString();
                            alarmEntry.lastUpdate = lastUpdate;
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

                    // Process ACKNOWLEDGMENT TIME - FIXED VERSION
                    if (ackTime !== null && ackTime !== undefined && ackTime !== "") {
                        try {
                            const ackDate = new Date(ackTime);
                            // Check if the date is valid AND not the Unix epoch
                            if (!isNaN(ackDate.getTime()) && ackDate.getTime() > 0) {
                                alarmEntry.formattedAckTime = ackDate.toLocaleString();
                                alarmEntry.ackDate = ackDate.toLocaleDateString();
                                alarmEntry.ackTimeOnly = ackDate.toLocaleTimeString();
                                alarmEntry.ackTime = ackTime;
                            } else {
                                alarmEntry.formattedAckTime = "Not acknowledged";
                                alarmEntry.ackDate = "N/A";
                                alarmEntry.ackTimeOnly = "N/A";
                                alarmEntry.ackTime = null;
                            }
                        } catch (e) {
                            console.error("Date parsing error for ackTime:", e);
                            alarmEntry.formattedAckTime = "Not acknowledged";
                            alarmEntry.ackDate = "N/A";
                            alarmEntry.ackTimeOnly = "N/A";
                            alarmEntry.ackTime = null;
                        }
                    } else {
                        // If ackTime is null, undefined, or empty
                        alarmEntry.formattedAckTime = "Not acknowledged";
                        alarmEntry.ackDate = "N/A";
                        alarmEntry.ackTimeOnly = "N/A";
                        alarmEntry.ackTime = null;
                    }

                    // Set default ackState if not found
                    if (!ackState) {
                        alarmEntry.ackstate = "unknown";
                    }
                    
                    // Calculate RESPONSE TIME (time between alarm and acknowledgment)
                    // Only calculate if we have VALID ackTime (not null)
                    if (alarmEntry.timestamp && alarmEntry.ackTime && 
                        (ackState === 'acknowledged' || ackState === 'acked' || 
                         ackState === 'acknowledgedactive' || ackState === 'acknowledgedinactive')) {
                        try {
                            const alarmTime = new Date(alarmEntry.timestamp);
                            const acknowledgeTime = new Date(alarmEntry.ackTime);
                            const diffMs = acknowledgeTime - alarmTime;
                            
                            if (diffMs > 0) {
                                alarmEntry.responseTime = diffMs;
                                alarmEntry.formattedResponseTime = formatDuration(diffMs);
                            } else {
                                alarmEntry.formattedResponseTime = "N/A";
                            }
                        } catch (e) {
                            console.error("Error calculating response time:", e);
                            alarmEntry.formattedResponseTime = "N/A";
                        }
                    } else {
                        alarmEntry.formattedResponseTime = "N/A";
                    }

                    // SMART DUPLICATE DETECTION
                    const alarmKey = `${alarmEntry.source || 'unknown'}_${alarmEntry.message || ''}_${alarmEntry.ackstate}_${alarmEntry.lastUpdate}`;
                    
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
                // Append only NEW alarms to existing data
                if (newAlarmData.length > 0) {
                    alarmData = [...alarmData, ...newAlarmData];
                    console.log(`✅ Added ${newAlarmData.length} new alarm cards`);
                    
                    // Sort by last update (newest first)
                    alarmData.sort((a, b) => new Date(b.lastUpdate || b.timestamp || 0) - new Date(a.lastUpdate || a.timestamp || 0));
                    
                    // Keep only recent alarms to prevent memory issues
                    if (alarmData.length > 200) {
                        console.log(`🧹 Trimming old alarms, keeping latest 200`);
                        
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
            
            // Calculate and display average acknowledgment time
            calculateAverageAckTime();

            displayAlarmCards();
        }).catch(function (error) {
            console.error("Error fetching alarm data:", error);
        });
    });
}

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
        const ackTimeDisplay = alarm.formattedAckTime || 'Not acknowledged';
        const responseTime = alarm.formattedResponseTime || 'N/A';
        
        const ackState = alarm.ackstate || 'unknown';
        const ackStateDisplay = formatAckState(ackState);
        const ackStateColor = getAckStateColor(ackState);
        
        // Determine if alarm is acknowledged based on ackTime existence
        const isAcknowledged = alarm.ackTime !== null && alarm.ackTime !== undefined && alarm.formattedAckTime !== 'Not acknowledged';
        const ackLabelStyle = isAcknowledged ? '' : 'color: #ff4444;'; // Red if not acknowledged
        
        card.innerHTML = `
            <h3 class="alarm-card__title">${alarmTitle}</h3>
            <p class="alarm-card__status" style="${statusColor}">${alarm.message || 'No message'}</p>
            <div class="alarm-card__details">
                <div class="alarm-card__timestamp-group">
                    <div class="alarm-card__timestamp-item">
                        <strong>Alarm Time:</strong> ${alarmOccurred}
                    </div>
                    <div class="alarm-card__timestamp-item">
                        <strong>Ack Time:</strong> <span style="${ackLabelStyle}">${ackTimeDisplay}</span>
                    </div>
                    <div class="alarm-card__timestamp-item">
                        <strong>Response Time:</strong> ${responseTime}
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

// Helper function to format duration in human-readable format
function formatDuration(milliseconds) {
    const seconds = Math.floor(milliseconds / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);
    
    if (days > 0) {
        return `${days}d ${hours % 24}h ${minutes % 60}m`;
    } else if (hours > 0) {
        return `${hours}h ${minutes % 60}m`;
    } else if (minutes > 0) {
        return `${minutes}m ${seconds % 60}s`;
    } else {
        return `${seconds}s`;
    }
}

// Calculate average acknowledgment time for all acknowledged alarms
function calculateAverageAckTime() {
    const acknowledgedAlarms = alarmData.filter(alarm => 
        alarm.responseTime && alarm.responseTime > 0
    );
    
    if (acknowledgedAlarms.length === 0) {
        console.log('No acknowledged alarms with valid response times');
        
        // Try to update UI element if it exists
        const avgTimeElement = document.getElementById('averageAckTime');
        if (avgTimeElement) {
            avgTimeElement.textContent = 'N/A';
        }
        return;
    }
    
    const totalResponseTime = acknowledgedAlarms.reduce((sum, alarm) => 
        sum + alarm.responseTime, 0
    );
    
    const averageMs = totalResponseTime / acknowledgedAlarms.length;
    const formattedAverage = formatDuration(averageMs);
    
    // Update UI element if it exists
    const avgTimeElement = document.getElementById('averageAckTime');
    if (avgTimeElement) {
        avgTimeElement.textContent = formattedAverage;
    }
    
    console.log(`📊 Average acknowledgment time: ${formattedAverage} (based on ${acknowledgedAlarms.length} acknowledged alarms)`);
}