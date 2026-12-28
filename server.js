const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

app.set("trust proxy", true);
app.disable("x-powered-by");
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

function normalizeIp(rawIp = "") {
  const firstIp = rawIp.split(",")[0].trim();
  return firstIp.startsWith("::ffff:") ? firstIp.slice(7) : firstIp;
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

// Route 1: Exact GPS Location (Bypasses VPNs/Proxies/Cell Towers)
app.post("/api/exact-location", async (req, res) => {
  try {
    const { latitude, longitude } = req.body;

    if (typeof latitude !== "number" || typeof longitude !== "number") {
      return res.status(400).json({ error: "Invalid GPS coordinates." });
    }

    const nominatimUrl = new URL("https://openstreetmap.org");
    nominatimUrl.searchParams.set("format", "jsonv2");
    nominatimUrl.searchParams.set("lat", latitude);
    nominatimUrl.searchParams.set("lon", longitude);

    const response = await fetch(nominatimUrl.href, {
      signal: AbortSignal.timeout(5000),
      headers: {
        Accept: "application/json",
        "User-Agent": "LocationDemoApp/1.0",
      },
    });

    if (!response.ok) {
      throw new Error(`Reverse geocode status ${response.status}`);
    }

    const data = await response.json();
    const addr = data.address || {};

    const locationPayload = {
      source: "GPS",
      city:
        addr.city ||
        addr.town ||
        addr.suburb ||
        addr.village ||
        addr.county ||
        "Unknown",
      region: addr.state || "Unknown",
      country: addr.country || "Unknown",
      latitude,
      longitude,
      note: "Exact device location via browser GPS.",
    };

    console.log(
      "[GPS LOCATION CAPTURED]",
      JSON.stringify({
        timestamp: new Date().toISOString(),
        device: req.headers["user-agent"] || "Unknown",
        ...locationPayload,
      }),
    );

    res.json(locationPayload);
  } catch (error) {
    console.error("[GPS LOCATION ERROR]", error.message);
    res.status(500).json({ error: "Unable to determine exact location." });
  }
});

// Route 2: Fallback IP Location
app.get("/api/location", async (req, res) => {
  try {
    const rawIp =
      req.headers["cf-connecting-ip"] ||
      req.headers["x-forwarded-for"] ||
      req.ip;

    const ip = normalizeIp(rawIp);

    if (!ip) {
      console.warn("[LOCATION] Could not determine network IP.");
      return res.status(400).json({ error: "Could not determine network IP." });
    }

    if (isLoopbackOrPrivate(ip)) {
      console.warn(`[LOCATION] Private IP blocked: ${ip}`);
      return res.status(400).json({
        error: `Local or private IP addresses cannot be geolocated (${ip}).`,
      });
    }

    const lookupUrl = new URL(encodeURIComponent(ip), "https://ipwho.is").href;

    const response = await fetch(lookupUrl, {
      signal: AbortSignal.timeout(5000),
      headers: { Accept: "application/json" },
    });

    if (!response.ok) {
      throw new Error(`Upstream status ${response.status}`);
    }

    const data = await response.json();

    if (!data.success) {
      console.warn(`[LOCATION] Lookup failed for ${ip}: ${data.message}`);
      return res.status(400).json({
        error: data.message || "Location could not be estimated.",
      });
    }

    const isProxyOrHosting = data.connection?.type === "hosting";

    const locationPayload = {
      source: "IP",
      ip,
      city: data.city,
      region: data.region,
      country: data.country,
      countryCode: data.country_code,
      isp: data.connection?.isp || "Unknown",
      latitude: data.latitude,
      longitude: data.longitude,
      note: isProxyOrHosting
        ? `Approximate network location (routed via ${data.connection.isp} proxy/VPN).`
        : "This is an approximate network location.",
    };

    console.log(
      "[IP LOCATION CAPTURED]",
      JSON.stringify({
        timestamp: new Date().toISOString(),
        device: req.headers["user-agent"] || "Unknown",
        ...locationPayload,
      }),
    );

    res.json(locationPayload);
  } catch (error) {
    console.error(
      "[LOCATION ERROR] Lookup failed:",
      error.message,
      error.cause || "",
    );
    res.status(500).json({ error: "Unable to retrieve location." });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
