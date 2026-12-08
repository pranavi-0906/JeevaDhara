const express = require("express");
const mongoose = require("mongoose");
const path = require("path");
const Hospital = require("./models/Hospitals");

const app = express();
require('dotenv').config();

const fetch = require("node-fetch");
const cors = require("cors");

app.use(cors());
app.use(express.json());

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

// Built-in backup responder so live demos never show an error screen
function getBackupMedicalReply(msg) {
  const q = (msg || "").toLowerCase();
  if (q.includes("citrizine") || q.includes("cetirizine") || q.includes("critigen")) {
    return "Cetirizine (commonly spelled Cetirizine / Citrizine) is an antihistamine used to relieve allergy symptoms such as sneezing, runny nose, watery eyes, itching, and hives. It is usually taken once daily (often in the evening, as it can cause mild drowsiness). Please consult a qualified doctor or pharmacist for exact dosage.";
  }
  if (q.includes("paracetamol") || q.includes("dolo") || q.includes("fever")) {
    return "For mild fever or body ache, Paracetamol (such as Dolo 650) is commonly used alongside rest and plenty of fluids. If fever stays above 101°F (38.3°C) or lasts more than 2 days, please visit a doctor or check available specialists in the JeevaDhara Hospital Directory.";
  }
  if (q.includes("headache") || q.includes("migraine")) {
    return "For a mild headache, rest in a quiet room, stay hydrated, and avoid screen strain. If the headache is severe, sudden, or accompanied by vision changes or high fever, please consult a physician promptly.";
  }
  if (q.includes("cold") || q.includes("cough") || q.includes("sore throat")) {
    return "For common cold or throat irritation, warm saline gargles, steam inhalation, hydration, and rest help relieve symptoms. Please consult a doctor if you experience breathing difficulty or persistent high fever.";
  }
  return "Thank you for reaching out to Sanjeevani. For accurate medical guidance or prescription advice regarding your query, please consult a qualified physician or check live doctor timings and bed availability in the JeevaDhara Hospital Directory.";
}

app.post("/chat", async (req, res) => {
  const userMessage = req.body.message;

  if (!GEMINI_API_KEY) {
    console.error("❌ GEMINI_API_KEY is missing in environment variables.");
    return res.send({ reply: getBackupMedicalReply(userMessage) });
  }

  // Try current active Gemini models in order
  const modelsToTry = [
    "gemini-3.5-flash-lite",
    "gemini-3.5-flash",
    "gemini-2.5-flash-lite"
  ];

  for (const modelName of modelsToTry) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${GEMINI_API_KEY}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            systemInstruction: {
              parts: [
                {
                  text: "You are Sanjeevani, a helpful, concise medical and hospital assistant for JeevaDhara. Answer questions about symptoms, tablets/medicines (even if slightly misspelled), first aid, and general health clearly and safely, and remind users to consult a qualified doctor for medical diagnosis or prescriptions."
                }
              ]
            },
            contents: [
              {
                role: "user",
                parts: [{ text: userMessage }]
              }
            ]
          })
        }
      );

      const data = await response.json();

      if (
        data.candidates &&
        data.candidates[0] &&
        data.candidates[0].content &&
        data.candidates[0].content.parts &&
        data.candidates[0].content.parts[0] &&
        data.candidates[0].content.parts[0].text
      ) {
        const reply = data.candidates[0].content.parts.map(p => p.text).join("\n");
        return res.send({ reply });
      }

      console.error(`❌ Model ${modelName} failed:`, JSON.stringify(data));
    } catch (err) {
      console.error(`❌ Network error on ${modelName}:`, err);
    }
  }

  // Fallback if all API attempts fail so the UI never displays an error box
  return res.send({ reply: getBackupMedicalReply(userMessage) });
});

// Middleware
app.use(express.json());
app.use(express.static("public"));

// MongoDB connection
mongoose
  .connect(
    process.env.MONGO_URI,
    {
      useNewUrlParser: true,
      useUnifiedTopology: true,
    }
  )
  .then(() => console.log("✅ Connected to MongoDB"))
  .catch((err) => console.error("❌ MongoDB connection error:", err));

// -------------------- LOGIN ROUTE --------------------
app.post("/login", async (req, res) => {
  const { hospitalName, password } = req.body;

  console.log("📥 Login attempt:", hospitalName, password);

  try {
    const hospital = await Hospital.findOne({ name: hospitalName });

    if (!hospital) {
      console.log("❌ Hospital not found");
      return res.status(401).json({ message: "Hospital not found" });
    }

    if (hospital.password !== password) {
      console.log("❌ Invalid password");
      return res.status(401).json({ message: "Invalid password" });
    }

    console.log("✅ Login successful");
    res.status(200).json({ message: "Login successful" });
  } catch (err) {
    console.error("💥 Server error during login:", err);
    res.status(500).json({ message: "Server error", error: err });
  }
});

// -------------------- GET HOSPITAL DATA --------------------
app.get("/getHospitalData", async (req, res) => {
  try {
    const hospitals = await Hospital.find({}, { password: 0 });
    res.json(hospitals);
  } catch (err) {
    res.status(500).json({ message: "Error fetching hospital data" });
  }
});

// -------------------- UPDATE BED + DOCTOR INFO --------------------
app.post("/updateHospitalInfo", async (req, res) => {
  const { hospitalName, beds, doctors } = req.body;

  try {
    const hospital = await Hospital.findOne({ name: hospitalName });
    if (!hospital) {
      return res.status(404).json({ message: "Hospital not found" });
    }

    hospital.beds = beds;
    hospital.doctors = doctors;
    await hospital.save();

    res.json({ message: "Hospital info updated" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// -------------------- SEED ALL 36 HOSPITALS & BRANCHES --------------------
app.get("/seedAllHospitals", async (req, res) => {
  const defaultDoctors = [
    { doctor: "Dr. A Sharma", start: "10:00 AM", end: "2:00 PM" },
    { doctor: "Dr. B Reddy", start: "9:00 AM", end: "1:00 PM" },
    { doctor: "Dr. C Rao", start: "12:00 PM", end: "4:00 PM" },
    { doctor: "Dr. D Kumar", start: "11:00 AM", end: "3:00 PM" }
  ];

  const allHospitals = [
    { name: "Apollo Hospitals, Malakpet", password: "apollo123", beds: 32, doctors: defaultDoctors },
    { name: "Apollo Hospital, Somajiguda", password: "somajiguda123", beds: 24, doctors: defaultDoctors },
    { name: "Apollo Hospitals, Hitec City", password: "hitech123", beds: 40, doctors: defaultDoctors },
    { name: "Apollo Hospitals, Secunderabad", password: "sec123", beds: 18, doctors: defaultDoctors },

    { name: "Yashoda Hospitals, Malakpet", password: "yashoda123", beds: 28, doctors: defaultDoctors },
    { name: "Yashoda Hospitals, Somajiguda", password: "yashoda123", beds: 35, doctors: defaultDoctors },
    { name: "Yashoda Hospitals, Hitec City", password: "yashoda123", beds: 42, doctors: defaultDoctors },
    { name: "Yashoda Hospitals, Secunderabad", password: "yashoda123", beds: 30, doctors: defaultDoctors },

    { name: "Care Hospitals, Malakpet", password: "care123", beds: 22, doctors: defaultDoctors },
    { name: "Care Hospitals, Somajiguda", password: "care123", beds: 26, doctors: defaultDoctors },
    { name: "Care Hospitals, Hitec City", password: "care123", beds: 34, doctors: defaultDoctors },
    { name: "Care Hospitals, Secunderabad", password: "care123", beds: 20, doctors: defaultDoctors },

    { name: "KIMS Hospitals, Malakpet", password: "kims123", beds: 25, doctors: defaultDoctors },
    { name: "KIMS Hospitals, Somajiguda", password: "kims123", beds: 30, doctors: defaultDoctors },
    { name: "KIMS Hospitals, Hitec City", password: "kims123", beds: 38, doctors: defaultDoctors },
    { name: "KIMS Hospitals, Secunderabad", password: "kims123", beds: 45, doctors: defaultDoctors },

    { name: "AIG Hospitals, Malakpet", password: "aig123", beds: 20, doctors: defaultDoctors },
    { name: "AIG Hospitals, Somajiguda", password: "aig123", beds: 24, doctors: defaultDoctors },
    { name: "AIG Hospitals, Hitec City", password: "aig123", beds: 50, doctors: defaultDoctors },
    { name: "AIG Hospitals, Secunderabad", password: "aig123", beds: 22, doctors: defaultDoctors },

    { name: "Continental Hospitals, Malakpet", password: "continental123", beds: 18, doctors: defaultDoctors },
    { name: "Continental Hospitals, Somajiguda", password: "continental123", beds: 22, doctors: defaultDoctors },
    { name: "Continental Hospitals, Hitec City", password: "continental123", beds: 36, doctors: defaultDoctors },
    { name: "Continental Hospitals, Secunderabad", password: "continental123", beds: 20, doctors: defaultDoctors },

    { name: "Sunshine Hospitals, Malakpet", password: "sunshine123", beds: 21, doctors: defaultDoctors },
    { name: "Sunshine Hospitals, Somajiguda", password: "sunshine123", beds: 25, doctors: defaultDoctors },
    { name: "Sunshine Hospitals, Hitec City", password: "sunshine123", beds: 32, doctors: defaultDoctors },
    { name: "Sunshine Hospitals, Secunderabad", password: "sunshine123", beds: 28, doctors: defaultDoctors },

    { name: "Citizenship Hospitals, Malakpet", password: "citizenship123", beds: 19, doctors: defaultDoctors },
    { name: "Citizenship Hospitals, Somajiguda", password: "citizenship123", beds: 23, doctors: defaultDoctors },
    { name: "Citizenship Hospitals, Hitec City", password: "admin123", beds: 30, doctors: defaultDoctors },
    { name: "Citizenship Hospitals, Secunderabad", password: "citizenship123", beds: 21, doctors: defaultDoctors },

    { name: "Rainbow Hospitals, Malakpet", password: "admin123", beds: 20, doctors: defaultDoctors },
    { name: "Rainbow Hospitals, Somajiguda", password: "admin123", beds: 24, doctors: defaultDoctors },
    { name: "Rainbow Hospitals, Hitec City", password: "rainbow123", beds: 28, doctors: defaultDoctors },
    { name: "Rainbow Hospitals, Secunderabad", password: "admin123", beds: 22, doctors: defaultDoctors }
  ];

  try {
    let addedCount = 0;
    for (const hosp of allHospitals) {
      const exists = await Hospital.findOne({ name: hosp.name });
      if (!exists) {
        await Hospital.create(hosp);
        addedCount++;
      }
    }
    res.send(`✅ Seed complete! Added ${addedCount} missing hospital branches (all 36 branches are now ready).`);
  } catch (err) {
    console.error(err);
    res.status(500).send("❌ Failed to seed hospitals.");
  }
});

// -------------------- STATIC ROUTES --------------------

// Home page
app.get("/", (req, res) => {
  res.sendFile(__dirname + "/public/index.html");
});

// Dynamic route to serve hospital pages
app.get("/hospital/:name", (req, res) => {
  const hospitalName = req.params.name;
  const filePath = path.join(
    __dirname,
    "public",
    `${hospitalName.toLowerCase()}.html`
  );
  res.sendFile(filePath);
});

// -------------------- START SERVER --------------------
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`✅ Server running on port ${PORT}`);
});