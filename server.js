const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

if (process.env.NODE_ENV === "production") {
  app.set("trust proxy", 1);
}

app.disable("x-powered-by");
app.use(express.static(path.join(__dirname, "public")));

function normalizeIp(rawIp = "") {
  return rawIp.startsWith("::ffff:") ? rawIp.slice(7) : rawIp;
}

function isLoopbackOrPrivate(ip) {
  return (
    ip === "::1" ||
    ip === "127.0.0.1" ||
    ip.startsWith("10.") ||
    ip.startsWith("192.168.") ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip) ||
    ip.startsWith("fc") ||
    ip.startsWith("fd")
  );
}

app.get("/api/location", async (req, res) => {
  try {
    const ip = normalizeIp(req.ip);

    if (!ip) {
      return res.status(400).json({ error: "Could not determine network IP." });
    }

    if (isLoopbackOrPrivate(ip)) {
      return res.status(400).json({
        error: "Local or private IP addresses cannot be geolocated.",
      });
    }

    const response = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`, {
      signal: AbortSignal.timeout(5000),
      headers: { Accept: "application/json" },
    });

    if (!response.ok) {
      throw new Error(`Upstream status ${response.status}`);
    }

    const data = await response.json();

    if (!data.success) {
      return res
        .status(400)
        .json({ error: "Location could not be estimated." });
    }

    res.json({
      city: data.city,
      region: data.region,
      country: data.country,
      countryCode: data.country_code,
      latitude: data.latitude,
      longitude: data.longitude,
      note: "This is an approximate network location.",
    });
  } catch (error) {
    console.error("Lookup failed:", error.message);
    res.status(500).json({ error: "Unable to retrieve location." });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
