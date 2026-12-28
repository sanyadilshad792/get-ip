const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

app.set("trust proxy", true);
app.disable("x-powered-by");
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

app.post("/api/exact-location", (req, res) => {
  const {
    city,
    region,
    country,
    fullAddress,
    latitude,
    longitude,
    accuracyMeters,
  } = req.body;

  if (typeof latitude !== "number" || typeof longitude !== "number") {
    return res.status(400).json({ error: "Invalid GPS coordinates." });
  }

  const locationPayload = {
    city: city || "Unknown",
    region: region || "Unknown",
    country: country || "Unknown",
    fullAddress: fullAddress || "Unavailable",
    latitude,
    longitude,
    accuracyMeters: accuracyMeters ?? null,
  };

  console.log(
    "[EXACT LOCATION CAPTURED]",
    JSON.stringify({
      timestamp: new Date().toISOString(),
      device: req.headers["user-agent"] || "Unknown",
      ...locationPayload,
    }),
  );

  res.json(locationPayload);
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
