
// =============================================
// TOURMATE - WORLDWIDE TRAVEL DISCOVERY
// Dynamic City Search + Attractions + GPS + Directions
// =============================================


// =============================================
// 1. INITIALIZE MAP
// =============================================

const map = L.map("map").setView([20.5937, 78.9629], 5);

L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
}).addTo(map);


// =============================================
// 2. HTML ELEMENTS
// =============================================

const searchInput = document.getElementById("searchInput");
const searchBtn = document.getElementById("searchBtn");
const locationBtn = document.getElementById("locationBtn");

const locationMessage = document.getElementById("locationMessage");

// IMPORTANT: Your HTML uses searchMessage, not cityMessage.
const searchMessage = document.getElementById("searchMessage");

const resultsMessage = document.getElementById("resultsMessage");

const categoryButtons = document.querySelectorAll(".category-btn");

const placesContainer = document.getElementById("placesContainer");


// Check required HTML elements

if (
    !searchInput ||
    !searchBtn ||
    !locationBtn ||
    !searchMessage ||
    !locationMessage ||
    !resultsMessage ||
    !placesContainer
) {
    throw new Error("TourMate HTML elements are missing. Check your element IDs.");
}


// =============================================
// 3. APPLICATION VARIABLES
// =============================================

let currentCity = null;

let places = [];

let activeCategory = "All";

let cityMarker = null;

let userLocationMarker = null;

let userAccuracyCircle = null;

let userCoordinates = null;

let routingControl = null;

let searchRequestNumber = 0;


// Multiple Overpass servers for reliability

const overpassServers = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter"
];


// =============================================
// 4. CITY SEARCH
// =============================================

async function searchCity() {

    const cityName = searchInput.value.trim();

    if (!cityName) {

        searchMessage.textContent = "Please enter a city name.";

        return;
    }

    const requestNumber = ++searchRequestNumber;

    searchBtn.disabled = true;

    searchBtn.textContent = "Searching...";

    searchMessage.textContent = `Finding ${cityName}...`;

    resultsMessage.textContent = "Loading famous destinations...";

    clearRoute();

    // Clear previous attractions

    places.forEach(place => {

        if (place.marker && map.hasLayer(place.marker)) {

            map.removeLayer(place.marker);

        }

    });

    places = [];

    placesContainer.innerHTML = "";

    // Reset category

    activeCategory = "All";

    categoryButtons.forEach(button => {

        button.classList.toggle(
            "active",
            button.dataset.category === "All"
        );

    });

    try {

        // Search city using OpenStreetMap Nominatim

        const response = await fetch(
            `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(cityName)}`
        );

        if (!response.ok) {

            throw new Error("City search service is unavailable.");

        }

        const data = await response.json();

        if (!data.length) {

            throw new Error("City not found. Try another city.");

        }

        if (requestNumber !== searchRequestNumber) return;

        const latitude = Number(data[0].lat);

        const longitude = Number(data[0].lon);

        currentCity = {

            name: data[0].name || cityName,

            displayName: data[0].display_name,

            latitude,

            longitude

        };


        // Move map to city

        map.flyTo([latitude, longitude], 12);


        // Create or update city marker

        if (!cityMarker) {

            cityMarker = L.marker([latitude, longitude]).addTo(map);

        } else {

            cityMarker.setLatLng([latitude, longitude]);

            if (!map.hasLayer(cityMarker)) {

                cityMarker.addTo(map);

            }

        }

        cityMarker.bindPopup(
            `<b>${escapeHTML(currentCity.displayName)}</b>`
        );

        cityMarker.openPopup();


        searchMessage.textContent =
            `Finding famous places in ${currentCity.name}...`;


        // Fetch attractions

        await loadCityPlaces(
            latitude,
            longitude,
            requestNumber
        );

    }

    catch (error) {

        if (requestNumber !== searchRequestNumber) return;

        console.error("City Search Error:", error);

        searchMessage.textContent = error.message;

        resultsMessage.textContent =
            "Unable to load destinations. Please try again.";

    }

    finally {

        if (requestNumber === searchRequestNumber) {

            searchBtn.disabled = false;

            searchBtn.textContent = "Explore City";

        }

    }

}


// Search button

searchBtn.addEventListener("click", searchCity);


// Enter key search

searchInput.addEventListener("keydown", function(event) {

    if (event.key === "Enter") {

        searchCity();

    }

});


// =============================================
// 5. FETCH ATTRACTIONS FROM OVERPASS API
// =============================================

async function loadCityPlaces(latitude, longitude, requestNumber) {

    const radius = 20000;

    resultsMessage.textContent =
        "Searching for tourist attractions, museums, lakes and historical places...";


    // Expanded Overpass query

    const query = `
        [out:json][timeout:60];

        (
            nwr(around:${radius},${latitude},${longitude})
            ["tourism"~"^(attraction|museum|gallery|viewpoint|artwork|zoo|theme_park|aquarium)$"];

            nwr(around:${radius},${latitude},${longitude})
            ["historic"~"^(monument|castle|archaeological_site|memorial|fort|ruins|manor|city_gate|battlefield)$"];

            nwr(around:${radius},${latitude},${longitude})
            ["water"="lake"];

            nwr(around:${radius},${latitude},${longitude})
            ["natural"="water"]["water"="lake"];

            nwr(around:${radius},${latitude},${longitude})
            ["building"="temple"];

            nwr(around:${radius},${latitude},${longitude})
            ["historic"="temple"];

            nwr(around:${radius},${latitude},${longitude})
            ["amenity"="place_of_worship"]["religion"~"^(hindu|buddhist)$"];
        );

        out center tags;
    `;


    let data = null;

    let lastError = null;


    // Try multiple servers

    for (const server of overpassServers) {

        if (requestNumber !== searchRequestNumber) return;

        try {

            console.log("Trying attraction server:", server);

            const controller = new AbortController();

            const timeout = setTimeout(
                () => controller.abort(),
                65000
            );

            let response;

            try {

                response = await fetch(server, {

                    method: "POST",

                    headers: {
                        "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8"
                    },

                    body: new URLSearchParams({
                        data: query
                    }),

                    signal: controller.signal

                });

            } finally {

                clearTimeout(timeout);

            }

            if (!response.ok) {

                throw new Error(
                    `Overpass server returned ${response.status}`
                );

            }

            const result = await response.json();

            if (!result.elements) {

                throw new Error("Invalid attraction data received.");

            }

            data = result;

            console.log(
                "Attractions retrieved:",
                data.elements.length
            );

            break;

        }

        catch (error) {

            lastError = error;

            console.warn(
                "Attraction server failed:",
                server,
                error
            );

        }

    }


    if (requestNumber !== searchRequestNumber) return;


    if (!data) {

        throw new Error(
            lastError
                ? "All attraction servers are temporarily unavailable. Please try again."
                : "No attraction data received."
        );

    }


    // =============================================
    // 6. PROCESS AND REMOVE DUPLICATES
    // =============================================

    const uniquePlaces = new Map();

    data.elements.forEach(element => {

        const tags = element.tags || {};

        const name =
            tags.name ||
            tags["name:en"] ||
            tags.official_name ||
            tags["name:local"];

        if (!name) return;


        const lat = element.lat ?? element.center?.lat;

        const lon = element.lon ?? element.center?.lon;

        if (lat == null || lon == null) return;


        const category = getCategory(tags);

        if (!category) return;


        const id = `${element.type}-${element.id}`;


        uniquePlaces.set(id, {

            id: id,

            name: name,

            category: category,

            latitude: Number(lat),

            longitude: Number(lon),

            description:
                tags.description ||
                `Explore ${name}, a ${category.toLowerCase()} in ${currentCity.name}.`,

            marker: null

        });

    });


    places = Array.from(uniquePlaces.values());


    console.log(
        "Processed destinations:",
        places.length
    );


    // =============================================
    // 7. HANDLE EMPTY RESULTS
    // =============================================

    if (places.length === 0) {

        resultsMessage.textContent =
            `No mapped attractions found near ${currentCity.name}. Try another city or a larger search area.`;

        searchMessage.textContent =
            `City found: ${currentCity.name}. No matching attractions were returned by OpenStreetMap.`;

        applyFilters();

        return;

    }


    // =============================================
    // 8. CREATE MAP MARKERS
    // =============================================

    places.forEach(place => {

        place.marker = L.marker([

            place.latitude,

            place.longitude

        ]);


        place.marker.bindPopup(`

            <div class="place-popup">

                <h3>${escapeHTML(place.name)}</h3>

                <p>
                    <strong>${escapeHTML(place.category)}</strong>
                </p>

                <p>${escapeHTML(place.description)}</p>

                <button
                    class="popup-direction-btn"
                    data-place-id="${escapeHTML(place.id)}">

                    Get Directions

                </button>

            </div>

        `);

    });


    // Show all attractions initially

    applyFilters();


    searchMessage.textContent =
        `Famous places loaded successfully for ${currentCity.name}!`;

}


// =============================================
// 9. IDENTIFY ATTRACTION CATEGORY
// =============================================

function getCategory(tags) {


    // Museums

    if (tags.tourism === "museum") {

        return "Museum";

    }


    // Temples

    if (

        tags.building === "temple" ||

        tags.historic === "temple" ||

        (

            tags.amenity === "place_of_worship" &&

            ["hindu", "buddhist"].includes(tags.religion)

        )

    ) {

        return "Temple";

    }


    // Lakes

    if (

        tags.water === "lake" ||

        (

            tags.natural === "water" &&

            tags.water === "lake"

        )

    ) {

        return "Lake";

    }


    // Historical places

    const historicalTypes = [

        "monument",

        "castle",

        "archaeological_site",

        "memorial",

        "fort",

        "ruins",

        "manor",

        "city_gate",

        "battlefield"

    ];

    if (historicalTypes.includes(tags.historic)) {

        return "Historical Place";

    }


    // Tourist places

    if (

        [

            "attraction",

            "gallery",

            "viewpoint",

            "artwork",

            "zoo",

            "theme_park",

            "aquarium"

        ].includes(tags.tourism)

    ) {

        return "Tourist Place";

    }


    return null;

}


// =============================================
// 10. CATEGORY FILTER BUTTONS
// =============================================

categoryButtons.forEach(button => {

    button.addEventListener("click", function() {

        activeCategory = button.dataset.category;


        categoryButtons.forEach(btn => {

            btn.classList.remove("active");

        });


        button.classList.add("active");


        applyFilters();

    });

});


// =============================================
// 11. FILTER ATTRACTIONS
// =============================================

function applyFilters() {

    const filteredPlaces = places.filter(place => {

        return (

            activeCategory === "All" ||

            place.category === activeCategory

        );

    });


    // Show or hide map markers

    places.forEach(place => {

        const shouldShow = filteredPlaces.includes(place);

        if (shouldShow && !map.hasLayer(place.marker)) {

            place.marker.addTo(map);

        }

        if (!shouldShow && map.hasLayer(place.marker)) {

            map.removeLayer(place.marker);

        }

    });


    // Update result count

    resultsMessage.textContent =

        `Showing ${filteredPlaces.length} of ${places.length} destinations`;


    // Display cards below map

    displayPlaceCards(filteredPlaces);


    // Adjust map view

    if (filteredPlaces.length > 0) {

        const bounds = L.latLngBounds(

            filteredPlaces.map(place => [

                place.latitude,

                place.longitude

            ])

        );

        map.fitBounds(bounds, {

            padding: [40, 40],

            maxZoom: 14

        });

    }

    else if (currentCity) {

        map.flyTo([

            currentCity.latitude,

            currentCity.longitude

        ], 12);

    }

}


// =============================================
// 12. DISPLAY DESTINATION CARDS
// =============================================

function displayPlaceCards(filteredPlaces) {

    placesContainer.innerHTML = "";


    if (filteredPlaces.length === 0) {

        const message = document.createElement("p");

        message.className = "no-places";

        message.textContent = places.length === 0

            ? "Search for a city to discover its attractions."

            : "No places found in this category. Try another category.";

        placesContainer.appendChild(message);

        return;

    }


    filteredPlaces.forEach(place => {

        const card = document.createElement("div");

        card.className = "place-card";


        const title = document.createElement("h3");

        title.textContent = place.name;


        const category = document.createElement("span");

        category.className = "place-category";

        category.textContent = place.category;


        const description = document.createElement("p");

        description.textContent = place.description;


        const button = document.createElement("button");

        button.className = "view-map-btn";

        button.textContent = "View on Map & Get Directions";


        button.addEventListener("click", function() {

            showDirections(place.id);

        });


        card.appendChild(title);

        card.appendChild(category);

        card.appendChild(description);

        card.appendChild(button);


        placesContainer.appendChild(card);

    });

}


// =============================================
// 13. DIRECTIONS FROM MAP POPUP
// =============================================

map.on("popupopen", function(event) {

    const popupElement = event.popup.getElement();

    if (!popupElement) return;


    const button = popupElement.querySelector(
        ".popup-direction-btn"
    );

    if (!button) return;


    button.addEventListener("click", function() {

        showDirections(button.dataset.placeId);

    });

});


// =============================================
// 14. SHOW DIRECTIONS
// =============================================

function showDirections(placeId) {

    const place = places.find(item => item.id === placeId);

    if (!place || !currentCity) return;


    clearRoute();


    // Default starting point: searched city centre

    let origin = [

        currentCity.latitude,

        currentCity.longitude

    ];


    // Use GPS when available and within 50 km

    if (

        userCoordinates &&

        getDistance(

            userCoordinates.latitude,

            userCoordinates.longitude,

            currentCity.latitude,

            currentCity.longitude

        ) < 50

    ) {

        origin = [

            userCoordinates.latitude,

            userCoordinates.longitude

        ];

    }


    // Zoom to selected destination

    map.flyTo([

        place.latitude,

        place.longitude

    ], 15);


    // Check routing library

    if (!L.Routing) {

        alert(
            "Directions library is not loaded. Please refresh the page."
        );

        return;

    }


    // Draw route

    routingControl = L.Routing.control({

        waypoints: [

            L.latLng(origin[0], origin[1]),

            L.latLng(

                place.latitude,

                place.longitude

            )

        ],

        routeWhileDragging: false,

        addWaypoints: false,

        draggableWaypoints: false,

        showAlternatives: false,

        fitSelectedRoutes: true,

        lineOptions: {

            styles: [

                {

                    color: "#087f8c",

                    opacity: 0.85,

                    weight: 6

                }

            ]

        }

    }).addTo(map);


    routingControl.on("routingerror", function() {

        alert(
            "Unable to calculate directions. Please try again."
        );

    });

}


// =============================================
// 15. CLEAR PREVIOUS ROUTE
// =============================================

function clearRoute() {

    if (routingControl) {

        map.removeControl(routingControl);

        routingControl = null;

    }

}


// =============================================
// 16. GPS LOCATION DETECTION
// =============================================

locationBtn.addEventListener("click", function() {


    if (!navigator.geolocation) {

        locationMessage.textContent =
            "GPS is not supported by your browser.";

        return;

    }


    locationMessage.textContent =
        "Detecting your current location...";


    locationBtn.disabled = true;


    navigator.geolocation.getCurrentPosition(

        function(position) {

            const latitude = position.coords.latitude;

            const longitude = position.coords.longitude;

            const accuracy = position.coords.accuracy;


            // Save coordinates

            userCoordinates = {

                latitude,

                longitude

            };


            // Move map

            map.flyTo([

                latitude,

                longitude

            ], 15);


            // Create or update GPS marker

            if (!userLocationMarker) {

                userLocationMarker = L.marker([

                    latitude,

                    longitude

                ]).addTo(map);

                userLocationMarker.bindPopup(
                    "<b>Your Current Location</b>"
                );

            }

            else {

                userLocationMarker.setLatLng([

                    latitude,

                    longitude

                ]);

                if (!map.hasLayer(userLocationMarker)) {

                    userLocationMarker.addTo(map);

                }

            }


            // GPS accuracy circle

            if (!userAccuracyCircle) {

                userAccuracyCircle = L.circle(

                    [latitude, longitude],

                    {

                        radius: accuracy

                    }

                ).addTo(map);

            }

            else {

                userAccuracyCircle.setLatLng([

                    latitude,

                    longitude

                ]);

                userAccuracyCircle.setRadius(accuracy);

            }


            userLocationMarker.openPopup();


            locationMessage.textContent =
                "Your location was detected successfully!";


            locationBtn.disabled = false;

        },


        function(error) {


            const errors = {

                1: "Location permission denied. Allow location access.",

                2: "Your location is currently unavailable.",

                3: "Location request timed out. Please try again."

            };


            locationMessage.textContent =

                errors[error.code] ||

                "Unable to detect your location.";


            locationBtn.disabled = false;

        },


        {

            enableHighAccuracy: true,

            timeout: 15000,

            maximumAge: 0

        }

    );

});


// =============================================
// 17. DISTANCE CALCULATION
// =============================================

function getDistance(lat1, lon1, lat2, lon2) {

    const toRadians = degrees => degrees * Math.PI / 180;

    const earthRadius = 6371;

    const dLat = toRadians(lat2 - lat1);

    const dLon = toRadians(lon2 - lon1);


    const a =

        Math.sin(dLat / 2) ** 2 +

        Math.cos(toRadians(lat1)) *

        Math.cos(toRadians(lat2)) *

        Math.sin(dLon / 2) ** 2;


    return earthRadius * 2 *

        Math.atan2(

            Math.sqrt(a),

            Math.sqrt(1 - a)

        );

}


// =============================================
// 18. SAFE HTML ESCAPING
// =============================================

function escapeHTML(value) {

    return String(value).replace(/[&<>"']/g, character => {

        const entities = {

            "&": "&amp;",

            "<": "&lt;",

            ">": "&gt;",

            '"': "&quot;",

            "'": "&#39;"

        };

        return entities[character];

    });

}


// =============================================
// 19. INITIAL APPLICATION STATE
// =============================================

resultsMessage.textContent =
    "Search for a city to discover its famous attractions.";

searchMessage.textContent = "";

locationMessage.textContent = "";

console.log(
    "TourMate worldwide travel discovery system loaded successfully!"
);
