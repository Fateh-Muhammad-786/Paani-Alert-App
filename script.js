import { db, storage, auth } from "./firebase.js";

import {
  collection,
  addDoc,
  onSnapshot,
  serverTimestamp,
  doc,
  updateDoc,
  runTransaction,
  query,
  orderBy
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

import {
  ref,
  uploadBytes,
  getDownloadURL
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-storage.js";

import {
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";

// Apne Firebase Authentication wale admin email se replace karein.
const ADMIN_EMAIL = "YOUR_ADMIN_EMAIL@example.com";

const $ = (id) => document.getElementById(id);

let isAdmin = false;
let latestReports = [];
let map;
let markersLayer;

// -----------------------------
// General helper functions
// -----------------------------

function showMessage(element, message, isError = false) {
  element.textContent = message;
  element.style.color = isError ? "#b42318" : "#087e8b";
}

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[character]);
}

function formatDate(timestamp) {
  if (!timestamp || typeof timestamp.toDate !== "function") {
    return "Just now";
  }

  return timestamp.toDate().toLocaleString();
}

function statusClass(status) {
  if (status === "Fixed") return "fixed";
  if (status === "In Progress") return "in-progress";
  return "";
}

// -----------------------------
// Map setup
// -----------------------------

function initializeMap() {
  if (!window.L || map) return;

  map = L.map("map").setView([24.8607, 67.0011], 11);

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap contributors",
    maxZoom: 19
  }).addTo(map);

  markersLayer = L.layerGroup().addTo(map);
}

function updateMap(reports) {
  if (!map || !markersLayer) return;

  markersLayer.clearLayers();

  reports.forEach((report) => {
    const lat = Number(report.latitude);
    const lng = Number(report.longitude);

    if (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -90 && lat <= 90 &&
      lng >= -180 && lng <= 180
    ) {
      L.marker([lat, lng])
        .bindPopup(`
          <strong>${escapeHTML(report.problemType)}</strong>
          <br>${escapeHTML(report.location)}
          <br>Status: ${escapeHTML(report.status || "New")}
        `)
        .addTo(markersLayer);
    }
  });
}

// -----------------------------
// Photo preview
// -----------------------------

let previewUrl = null;

$("photo").addEventListener("change", () => {
  const file = $("photo").files[0];
  const preview = $("photoPreview");

  if (previewUrl) {
    URL.revokeObjectURL(previewUrl);
    previewUrl = null;
  }

  preview.hidden = true;
  preview.removeAttribute("src");

  if (!file) return;

  if (!file.type.startsWith("image/")) {
    showMessage($("reportMessage"), "Please select an image file.", true);
    $("photo").value = "";
    return;
  }

  if (file.size > 1024 * 1024) {
    showMessage($("reportMessage"), "Image size must be 1 MB or less.", true);
    $("photo").value = "";
    return;
  }

  previewUrl = URL.createObjectURL(file);
  preview.src = previewUrl;
  preview.hidden = false;
});

// -----------------------------
// Get current location
// -----------------------------

$("locationBtn").addEventListener("click", () => {
  const message = $("locationMessage");

  if (!navigator.geolocation) {
    showMessage(message, "Geolocation is not supported by this browser.", true);
    return;
  }

  showMessage(message, "Getting your location...");

  navigator.geolocation.getCurrentPosition(
    (position) => {
      $("latitude").value = position.coords.latitude;
      $("longitude").value = position.coords.longitude;

      showMessage(message, "Location added successfully.");
    },
    (error) => {
      let errorMessage = "Unable to get your location.";

      if (error.code === 1) {
        errorMessage = "Location permission was denied. You can enter your area manually.";
      } else if (error.code === 2) {
        errorMessage = "Your location is currently unavailable.";
      } else if (error.code === 3) {
        errorMessage = "Location request timed out. Please try again.";
      }

      showMessage(message, errorMessage, true);
    },
    {
      enableHighAccuracy: true,
      timeout: 12000,
      maximumAge: 0
    }
  );
});

// -----------------------------
// Upload report photo
// -----------------------------

async function uploadReportPhoto(file) {
  if (!file) return "";

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const filePath = `reports/${Date.now()}_${safeName}`;
  const fileRef = ref(storage, filePath);

  await uploadBytes(fileRef, file, {
    contentType: file.type
  });

  return await getDownloadURL(fileRef);
}

// -----------------------------
// Submit water problem report
// -----------------------------

$("reportForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  const button = $("reportSubmit");
  const message = $("reportMessage");
  const file = $("photo").files[0];

  if (file && (!file.type.startsWith("image/") || file.size > 1024 * 1024)) {
    showMessage(message, "Please choose a valid image of 1 MB or less.", true);
    return;
  }

  button.disabled = true;
  button.textContent = "Submitting...";

  try {
    let photoURL = "";

    if (file) {
      photoURL = await uploadReportPhoto(file);
    }

    const latitude = $("latitude").value;
    const longitude = $("longitude").value;

    await addDoc(collection(db, "reports"), {
      problemType: $("problemType").value,
      description: $("description").value.trim(),
      location: $("location").value.trim(),
      latitude: latitude ? Number(latitude) : null,
      longitude: longitude ? Number(longitude) : null,
      photoURL,
      status: "New",
      createdAt: serverTimestamp()
    });

    $("reportForm").reset();
    $("photoPreview").hidden = true;

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      previewUrl = null;
    }

    showMessage(message, "Your report has been submitted successfully!");
    showMessage($("locationMessage"), "Location is optional. You can enter your area manually.");

  } catch (error) {
    console.error("Report submission error:", error);
    showMessage(message, error.message || "Could not submit your report. Please try again.", true);
  } finally {
    button.disabled = false;
    button.textContent = "Submit Report";
  }
});

// -----------------------------
// Display reports
// -----------------------------

function renderReports(reports) {
  const container = $("reportsContainer");

  if (reports.length === 0) {
    container.innerHTML = `<p class="empty-state">No reports have been submitted yet.</p>`;
    return;
  }

  container.innerHTML = reports.map((report) => {
    const image = report.photoURL
      ? `<img src="${escapeHTML(report.photoURL)}" alt="Water problem report photo" loading="lazy">`
      : "";

    const status = report.status || "New";

    return `
      <article class="report-card">
        ${image}
        <div class="report-content">
          <h3>${escapeHTML(report.problemType)}</h3>
          <p>${escapeHTML(report.description)}</p>
          <div class="report-meta">
            <span>${escapeHTML(report.location)}</span>
            <span class="status ${statusClass(status)}">${escapeHTML(status)}</span>
          </div>
          <p class="hint">${escapeHTML(formatDate(report.createdAt))}</p>
        </div>
      </article>
    `;
  }).join("");
}

// -----------------------------
// Admin report controls
// -----------------------------

function renderAdminReports() {
  const panel = $("adminPanel");

  panel.querySelectorAll(".admin-report-list").forEach((item) => item.remove());

  if (!isAdmin) return;

  const list = document.createElement("div");
  list.className = "admin-report-list";

  if (latestReports.length === 0) {
    list.innerHTML = `<p class="empty-state">No reports available.</p>`;
  } else {
    list.innerHTML = latestReports.map((report) => `
      <div class="admin-report">
        <div>
          <strong>${escapeHTML(report.problemType)}</strong>
          <p>${escapeHTML(report.location)} · ${escapeHTML(report.description)}</p>
        </div>

        <select data-report-id="${escapeHTML(report.id)}" aria-label="Update report status">
          <option value="New" ${report.status === "New" ? "selected" : ""}>New</option>
          <option value="In Progress" ${report.status === "In Progress" ? "selected" : ""}>In Progress</option>
          <option value="Fixed" ${report.status === "Fixed" ? "selected" : ""}>Fixed</option>
        </select>
      </div>
    `).join("");
  }

  panel.appendChild(list);
}

$("adminPanel").addEventListener("change", async (event) => {
  const select = event.target;

  if (!select.matches("select[data-report-id]") || !isAdmin) return;

  const reportId = select.dataset.reportId;
  const newStatus = select.value;

  if (!["New", "In Progress", "Fixed"].includes(newStatus)) return;

  select.disabled = true;

  try {
    await updateDoc(doc(db, "reports", reportId), {
      status: newStatus
    });
  } catch (error) {
    console.error("Status update error:", error);
    showMessage($("adminMessage"), "Could not update report status.", true);
  } finally {
    select.disabled = false;
  }
});

// -----------------------------
// Real-time Firestore reports
// -----------------------------

const reportsQuery = query(
  collection(db, "reports"),
  orderBy("createdAt", "desc")
);

onSnapshot(
  reportsQuery,
  (snapshot) => {
    latestReports = snapshot.docs.map((document) => ({
      id: document.id,
      ...document.data()
    }));

    renderReports(latestReports);
    updateMap(latestReports);
    renderAdminReports();
  },
  (error) => {
    console.error("Reports loading error:", error);
    $("reportsContainer").innerHTML =
      `<p class="empty-state">Could not load reports. Please check your Firebase settings.</p>`;
  }
);

// -----------------------------
// Tanker request with safe queue number
// -----------------------------

$("tankerForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  const button = $("tankerSubmit");
  const result = $("queueResult");

  button.disabled = true;
  button.textContent = "Sending Request...";

  try {
    const name = $("tankerName").value.trim();
    const location = $("tankerLocation").value.trim();

    const counterRef = doc(db, "counters", "tankerQueue");
    const requestRef = doc(collection(db, "tankerRequests"));

    const queueNumber = await runTransaction(db, async (transaction) => {
      const counterSnapshot = await transaction.get(counterRef);

      const currentNumber = counterSnapshot.exists()
        ? Number(counterSnapshot.data().lastNumber || 0)
        : 0;

      const nextNumber = currentNumber + 1;

      transaction.set(counterRef, {
        lastNumber: nextNumber
      });

      transaction.set(requestRef, {
        name,
        location,
        queueNumber: nextNumber,
        createdAt: serverTimestamp()
      });

      return nextNumber;
    });

    $("tankerForm").reset();

    showMessage(
      result,
      `Your request was submitted. Your queue number is ${queueNumber}.`
    );

  } catch (error) {
    console.error("Tanker request error:", error);
    showMessage(result, "Could not submit your request. Please try again.", true);
  } finally {
    button.disabled = false;
    button.textContent = "Request Tanker";
  }
});

// -----------------------------
// Admin login
// -----------------------------

$("adminLoginForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  const button = $("adminLoginButton");
  const message = $("adminMessage");

  const email = $("adminEmail").value.trim();
  const password = $("adminPassword").value;

  if (email.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
    showMessage(message, "This email is not authorized as the admin email.", true);
    return;
  }

  button.disabled = true;
  button.textContent = "Logging in...";

  try {
    await signInWithEmailAndPassword(auth, email, password);
    showMessage(message, "Login successful.");
  } catch (error) {
    console.error("Admin login error:", error);
    showMessage(message, "Login failed. Check your email and password.", true);
  } finally {
    button.disabled = false;
    button.textContent = "Login";
  }
});

// -----------------------------
// Admin authentication state
// -----------------------------

onAuthStateChanged(auth, (user) => {
  isAdmin = Boolean(
    user &&
    user.emailVerified &&
    user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );

  $("adminLoginForm").hidden = isAdmin;
  $("adminPanel").hidden = !isAdmin;

  if (user && !isAdmin) {
    showMessage(
      $("adminMessage"),
      "This account is not an authorized verified admin account.",
      true
    );
  }

  renderAdminReports();
});

// -----------------------------
// Admin logout
// -----------------------------

$("adminLogout").addEventListener("click", async () => {
  try {
    await signOut(auth);
    showMessage($("adminMessage"), "You have logged out.");
  } catch (error) {
    console.error("Logout error:", error);
    showMessage($("adminMessage"), "Logout failed.", true);
  }
});

// -----------------------------
// Start app
// -----------------------------

$("year").textContent = new Date().getFullYear();

initializeMap();