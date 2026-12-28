const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

app.set("trust proxy", true);
app.disable("x-powered-by");
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

app.post("/api/exact-location", async (req, res) => {
  try {
    const { latitude, longitude, accuracy } = req.body;

    if (typeof latitude !== "number" || typeof longitude !== "number") {
      return res.status(400).json({ error: "Invalid GPS coordinates." });
    }

    // BigDataCloud free reverse-geocoding endpoint (no API key required, works on Render)
    const base = [
      "https:/",
      "api.bigdatacloud.net",
      "data",
      "reverse-geocode-client",
    ].join("/");

    const geoUrl = new URL(base);
    geoUrl.searchParams.set("latitude", String(latitude));
    geoUrl.searchParams.set("longitude", String(longitude));
    geoUrl.searchParams.set("localityLanguage", "en");

    const response = await fetch(geoUrl.href, {
      signal: AbortSignal.timeout(5000),
      headers: { Accept: "application/json" },
    });

    if (!response.ok) {
      throw new Error(`Reverse geocode status ${response.status}`);
    }

    const data = await response.json();

    // Build a clean readable address from administrative levels
    const adminParts = (data.localityInfo?.administrative || [])
      .map((item) => item.name)
      .filter(Boolean);

    const locationPayload = {
      city: data.locality || data.city || "Unknown",
      region: data.principalSubdivision || "Unknown",
      country: data.countryName || "Unknown",
      fullAddress: [...new Set(adminParts)].join(", ") || "Unavailable",
      latitude,
      longitude,
      accuracyMeters: accuracy ? Math.round(accuracy) : null,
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
  } catch (error) {
    console.error("[EXACT LOCATION ERROR]", error.message);
    res.status(500).json({ error: "Unable to determine exact location." });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
