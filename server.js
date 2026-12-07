require("dotenv").config();

const express = require("express");
const session = require("express-session");
const bcrypt = require("bcrypt");
const Database = require("better-sqlite3");
const path = require("path");
const crypto = require("crypto");
const fs = require("fs");

const app = express();
const PORT = process.env.PORT || 3000;

// ضروری سیکیورٹی سیٹنگز
if (!process.env.SESSION_SECRET ||
    !process.env.ADMIN_USERNAME ||
    !process.env.ADMIN_PASSWORD ||
    process.env.ADMIN_PASSWORD.length < 12) {
    console.error(
        "براہ کرم .env میں SESSION_SECRET، ADMIN_USERNAME اور کم از کم 12 حروف کا ADMIN_PASSWORD درج کریں۔"
    );
    process.exit(1);
}

if (process.env.NODE_ENV === "production") {
    app.set("trust proxy", 1);
}

// ڈیٹا بیس فولڈر
const dataDir = path.join(__dirname, "data");
fs.mkdirSync(dataDir, { recursive: true });

// SQLite Database
const db = new Database(path.join(dataDir, "madrasa.db"));

db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

// ڈیٹابیس ٹیبلز
db.exec(`
CREATE TABLE IF NOT EXISTS admins (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS students (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_name TEXT NOT NULL,
    father_name TEXT NOT NULL,
    date_of_birth TEXT,
    phone TEXT,
    address TEXT,
    class_name TEXT NOT NULL,
    previous_education TEXT,
    admission_date TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
`);

// پہلا ایڈمن خودکار بنانا
const adminHash = bcrypt.hashSync(process.env.ADMIN_PASSWORD, 12);

db.prepare(`
    INSERT OR IGNORE INTO admins (username, password)
    VALUES (?, ?)
`).run(process.env.ADMIN_USERNAME, adminHash);

// JSON اور فارم ڈیٹا
app.use(express.json({ limit: "20kb" }));
app.use(express.urlencoded({ extended: false, limit: "20kb" }));

// سیشن
app.use(session({
    name: "madrasa.sid",
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "strict",
        maxAge: 1000 * 60 * 60 * 4
    }
}));

// CSRF ٹوکن حاصل کرنا
app.get("/api/csrf-token", (req, res) => {
    if (!req.session.csrfToken) {
        req.session.csrfToken = crypto.randomBytes(32).toString("hex");
    }

    res.json({ csrfToken: req.session.csrfToken });
});

// تمام POST اور DELETE درخواستوں کی CSRF حفاظت
app.use("/api", (req, res, next) => {
    if (["POST", "DELETE", "PUT", "PATCH"].includes(req.method)) {
        const token = req.headers["x-csrf-token"];

        if (!token || !req.session.csrfToken ||
            token !== req.session.csrfToken) {
            return res.status(403).json({
                success: false,
                message: "Security token غلط ہے۔ صفحہ دوبارہ کھولیں۔"
            });
        }
    }

    next();
});

// ایڈمن کی تصدیق
function requireAdmin(req, res, next) {
    if (!req.session.adminId) {
        return res.status(401).json({
            success: false,
            message: "پہلے ایڈمن لاگ اِن کریں۔"
        });
    }

    next();
}

// ہوم پیج اور CSS/JS فائلیں
app.use(express.static(path.join(__dirname, "public")));

// ایڈمن لاگ اِن
app.post("/api/login", (req, res) => {
    const { username, password } = req.body;

    if (typeof username !== "string" ||
        typeof password !== "string" ||
        username.length > 100 ||
        password.length > 200) {
        return res.status(400).json({
            success: false,
            message: "درست معلومات درج کریں۔"
        });
    }

    const admin = db.prepare(
        "SELECT * FROM admins WHERE username = ?"
    ).get(username);

    if (!admin || !bcrypt.compareSync(password, admin.password)) {
        return res.status(401).json({
            success: false,
            message: "یوزر نیم یا پاس ورڈ غلط ہے۔"
        });
    }

    req.session.regenerate((err) => {
        if (err) {
            return res.status(500).json({
                success: false,
                message: "لاگ اِن میں مسئلہ پیش آیا۔"
            });
        }

        req.session.adminId = admin.id;
        req.session.csrfToken = crypto.randomBytes(32).toString("hex");

        res.json({
            success: true,
            message: "کامیابی سے لاگ اِن ہوگئے۔",
            csrfToken: req.session.csrfToken
        });
    });
});

// موجودہ ایڈمن کی معلومات
app.get("/api/me", requireAdmin, (req, res) => {
    const admin = db.prepare(
        "SELECT id, username FROM admins WHERE id = ?"
    ).get(req.session.adminId);

    res.json({ success: true, admin });
});

// ایڈمن لاگ آؤٹ
app.post("/api/logout", requireAdmin, (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            return res.status(500).json({
                success: false,
                message: "لاگ آؤٹ نہیں ہوسکا۔"
            });
        }

        res.clearCookie("madrasa.sid");
        res.json({
            success: true,
            message: "آپ لاگ آؤٹ ہوگئے ہیں۔"
        });
    });
});

// نیا طالب علم داخل کرنا
app.post("/api/students", requireAdmin, (req, res) => {
    const {
        student_name,
        father_name,
        date_of_birth,
        phone,
        address,
        class_name,
        previous_education,
        admission_date
    } = req.body;

    const requiredFields = [
        student_name,
        father_name,
        class_name,
        admission_date
    ];

    if (requiredFields.some(
        value => typeof value !== "string" || !value.trim()
    )) {
        return res.status(400).json({
            success: false,
            message: "نام، والد کا نام، کلاس اور داخلے کی تاریخ ضروری ہیں۔"
        });
    }

    const fields = [
        student_name, father_name, date_of_birth, phone,
        address, class_name, previous_education, admission_date
    ];

    if (fields.some(
        value => value != null &&
        (typeof value !== "string" || value.length > 500)
    )) {
        return res.status(400).json({
            success: false,
            message: "درج کردہ معلومات بہت طویل یا غلط ہیں۔"
        });
    }

    try {
        const result = db.prepare(`
            INSERT INTO students (
                student_name,
                father_name,
                date_of_birth,
                phone,
                address,
                class_name,
                previous_education,
                admission_date
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
            student_name.trim(),
            father_name.trim(),
            date_of_birth || "",
            phone || "",
            address || "",
            class_name.trim(),
            previous_education || "",
            admission_date
        );

        res.status(201).json({
            success: true,
            message: "طالب علم کا داخلہ کامیابی سے محفوظ ہوگیا۔",
            studentId: result.lastInsertRowid
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({
            success: false,
            message: "ڈیٹا محفوظ نہیں ہوسکا۔"
        });
    }
});

// تمام طلبہ کا ریکارڈ دیکھنا
app.get("/api/students", requireAdmin, (req, res) => {
    const students = db.prepare(`
        SELECT * FROM students
        ORDER BY id DESC
    `).all();

    res.json({
        success: true,
        total: students.length,
        students
    });
});

// کسی طالب علم کو تلاش کرنا
app.get("/api/students/:id", requireAdmin, (req, res) => {
    const id = Number(req.params.id);

    if (!Number.isSafeInteger(id) || id < 1) {
        return res.status(400).json({
            success: false,
            message: "غلط طالب علم نمبر۔"
        });
    }

    const student = db.prepare(
        "SELECT * FROM students WHERE id = ?"
    ).get(id);

    if (!student) {
        return res.status(404).json({
            success: false,
            message: "طالب علم نہیں ملا۔"
        });
    }

    res.json({ success: true, student });
});

// طالب علم کا ریکارڈ حذف کرنا
app.delete("/api/students/:id", requireAdmin, (req, res) => {
    const id = Number(req.params.id);

    if (!Number.isSafeInteger(id) || id < 1) {
        return res.status(400).json({
            success: false,
            message: "غلط طالب علم نمبر۔"
        });
    }

    const result = db.prepare(
        "DELETE FROM students WHERE id = ?"
    ).run(id);

    if (result.changes === 0) {
        return res.status(404).json({
            success: false,
            message: "طالب علم کا ریکارڈ نہیں ملا۔"
        });
    }

    res.json({
        success: true,
        message: "طالب علم کا ریکارڈ حذف ہوگیا۔"
    });
});

// غلط API درخواست
app.use("/api", (req, res) => {
    res.status(404).json({
        success: false,
        message: "یہ API راستہ موجود نہیں۔"
    });
});

// سرور چلانا
app.listen(PORT, () => {
    console.log("--------------------------------");
    console.log("Madrasa Management System");
    console.log(`Website: http://localhost:${PORT}`);
    console.log("Server successfully started!");
    console.log("--------------------------------");
});