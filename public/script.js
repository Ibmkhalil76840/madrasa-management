let csrfToken = "";

// HTML عناصر
const loginPage = document.getElementById("loginPage");
const dashboard = document.getElementById("dashboard");

const loginForm = document.getElementById("loginForm");
const admissionForm = document.getElementById("admissionForm");

const loginMessage = document.getElementById("loginMessage");
const admissionMessage = document.getElementById("admissionMessage");
const studentsMessage = document.getElementById("studentsMessage");

const admissionSection = document.getElementById("admissionSection");
const studentsSection = document.getElementById("studentsSection");

// پیغام دکھانے کا فنکشن
function showMessage(element, message, success = false) {
    element.textContent = message;
    element.style.color = success ? "green" : "red";
}

// CSRF ٹوکن حاصل کرنا
async function getCsrfToken() {
    const response = await fetch("/api/csrf-token");
    const data = await response.json();

    csrfToken = data.csrfToken;
}

// محفوظ درخواست بھیجنا
async function secureFetch(url, options = {}) {
    if (!csrfToken) {
        await getCsrfToken();
    }

    options.headers = {
        ...options.headers,
        "x-csrf-token": csrfToken
    };

    return fetch(url, options);
}

// لاگ اِن صفحہ دکھانا
function showLogin() {
    loginPage.classList.remove("hidden");
    dashboard.classList.add("hidden");
}

// ڈیش بورڈ دکھانا
function showDashboard() {
    loginPage.classList.add("hidden");
    dashboard.classList.remove("hidden");

    admissionSection.classList.add("hidden");
    studentsSection.classList.add("hidden");
}

// ہوم پیج پر واپس جانا
function showHome() {
    admissionSection.classList.add("hidden");
    studentsSection.classList.add("hidden");
}

// لاگ اِن فارم
loginForm.addEventListener("submit", async function(event) {
    event.preventDefault();

    const username = document.getElementById("username").value.trim();
    const password = document.getElementById("password").value;

    try {
        await getCsrfToken();

        const response = await secureFetch("/api/login", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ username, password })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || "لاگ اِن ناکام ہوگیا۔");
        }

        csrfToken = data.csrfToken;

        loginForm.reset();
        showMessage(loginMessage, data.message, true);
        showDashboard();

    } catch (error) {
        showMessage(loginMessage, error.message);
    }
});

// لاگ آؤٹ
document.getElementById("logoutBtn").addEventListener("click", async function() {
    try {
        const response = await secureFetch("/api/logout", {
            method: "POST"
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message);
        }

        csrfToken = "";
        showLogin();

    } catch (error) {
        alert(error.message);
    }
});

// داخلہ فارم کھولنا
document.getElementById("showAdmission").addEventListener("click", function() {
    showHome();
    admissionSection.classList.remove("hidden");
});

// طلبہ کا ریکارڈ کھولنا
document.getElementById("showStudents").addEventListener("click", function() {
    showHome();
    studentsSection.classList.remove("hidden");
    loadStudents();
});

// داخلہ فارم سے واپس
document.getElementById("backFromAdmission").addEventListener("click", showHome);

// طلبہ کے ریکارڈ سے واپس
document.getElementById("backFromStudents").addEventListener("click", showHome);

// نیا داخلہ محفوظ کرنا
admissionForm.addEventListener("submit", async function(event) {
    event.preventDefault();

    const formData = new FormData(admissionForm);
    const student = Object.fromEntries(formData.entries());

    try {
        const response = await secureFetch("/api/students", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(student)
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || "داخلہ محفوظ نہیں ہوا۔");
        }

        showMessage(admissionMessage, data.message, true);
        admissionForm.reset();

    } catch (error) {
        showMessage(admissionMessage, error.message);
    }
});

// محفوظ طریقے سے ٹیبل میں متن شامل کرنا
function addCell(row, value) {
    const cell = document.createElement("td");
    cell.textContent = value ?? "";
    row.appendChild(cell);
}

// طلبہ کا ریکارڈ حاصل کرنا
async function loadStudents() {
    const table = document.getElementById("studentsTable");

    table.replaceChildren();
    showMessage(studentsMessage, "ریکارڈ لوڈ ہورہا ہے...", true);

    try {
        const response = await fetch("/api/students");
        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || "ریکارڈ نہیں مل سکا۔");
        }

        showMessage(
            studentsMessage,
            "کل طلبہ: " + data.total,
            true
        );

        if (data.students.length === 0) {
            showMessage(studentsMessage, "ابھی کوئی طالب علم داخل نہیں ہوا۔");
            return;
        }

        data.students.forEach(function(student) {
            const row = document.createElement("tr");

            addCell(row, student.id);
            addCell(row, student.student_name);
            addCell(row, student.father_name);
            addCell(row, student.class_name);
            addCell(row, student.admission_date);

            const actionCell = document.createElement("td");
            const deleteButton = document.createElement("button");

            deleteButton.textContent = "حذف کریں";
            deleteButton.className = "delete-btn";

            deleteButton.addEventListener("click", function() {
                deleteStudent(student.id);
            });

            actionCell.appendChild(deleteButton);
            row.appendChild(actionCell);

            table.appendChild(row);
        });

    } catch (error) {
        showMessage(studentsMessage, error.message);
    }
}

// ریکارڈ تازہ کرنا
document.getElementById("refreshStudents").addEventListener("click", loadStudents);

// طالب علم حذف کرنا
async function deleteStudent(id) {
    const confirmed = confirm("کیا آپ واقعی اس طالب علم کا ریکارڈ حذف کرنا چاہتے ہیں؟");

    if (!confirmed) return;

    try {
        const response = await secureFetch("/api/students/" + id, {
            method: "DELETE"
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message);
        }

        showMessage(studentsMessage, data.message, true);
        loadStudents();

    } catch (error) {
        showMessage(studentsMessage, error.message);
    }
}

// ویب سائٹ شروع ہونے پر لاگ اِن چیک کرنا
async function startWebsite() {
    try {
        await getCsrfToken();

        const response = await fetch("/api/me");

        if (response.ok) {
            showDashboard();
        } else {
            showLogin();
        }

    } catch (error) {
        showLogin();
        showMessage(loginMessage, "سرور سے رابطہ نہیں ہوسکا۔");
    }
}

startWebsite();