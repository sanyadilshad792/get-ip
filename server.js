const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

app.set("trust proxy", true);
app.disable("x-powered-by");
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

    // Fixed URL with slash and dollar sign
    const lookupUrl = "https://ipwho.is" + encodeURIComponent(ip);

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

    const locationPayload = {
      ip,
      city: data.city,
      region: data.region,
      country: data.country,
      countryCode: data.country_code,
      latitude: data.latitude,
      longitude: data.longitude,
      note: "This is an approximate network location.",
    };

    console.log(
      "[LOCATION CAPTURED]",
      JSON.stringify({
        timestamp: new Date().toISOString(),
        device: req.headers["user-agent"] || "Unknown",
        ...locationPayload,
      }),
    );

    res.json(locationPayload);
  } catch (error) {
    // Logs the underlying network cause if fetch fails again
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
