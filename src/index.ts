import dotenv from 'dotenv';
import http from 'http';
import axios from 'axios';
import { WhoopMcpServer } from './mcp-server.js';
import { WhoopApiClient } from './whoop-api.js';
import { WhoopApiConfig } from './types.js';

// Load environment variables
dotenv.config();

// Validate required environment variables
const requiredEnvVars = ['WHOOP_CLIENT_ID', 'WHOOP_CLIENT_SECRET', 'WHOOP_REDIRECT_URI'];
const missingVars = requiredEnvVars.filter(varName => !process.env[varName]);

if (missingVars.length > 0) {
  console.error('Missing required environment variables:', missingVars.join(', '));
  console.error('Please create a .env file based on env.example');
  process.exit(1);
}

// Create WHOOP API configuration
const savedTokens = WhoopMcpServer.loadSavedTokens();

const config: WhoopApiConfig = {
  clientId: process.env.WHOOP_CLIENT_ID!,
  clientSecret: process.env.WHOOP_CLIENT_SECRET!,
  redirectUri: process.env.WHOOP_REDIRECT_URI!,
  accessToken: savedTokens?.access_token,
};

// Create and run the MCP server
const server = new WhoopMcpServer(config, savedTokens?.refresh_token);

server.run().catch((error) => {
  console.error('Failed to start WHOOP MCP Server:', error);
  process.exit(1);
});

// ── Local HTTP API for cycling-coach.html ──────────────────
const apiClient = new WhoopApiClient(config);
if (savedTokens?.access_token && savedTokens?.refresh_token) {
  apiClient.setAccessToken(savedTokens.access_token, savedTokens.refresh_token, 3600);
}

const httpServer = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Content-Type', 'application/json');

  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  if (req.url === '/api/whoop' && req.method === 'GET') {
    try {
      const [profile, recovery, sleep] = await Promise.all([
        apiClient.getUserProfile(),
        apiClient.getRecoveryCollection({ limit: 1 }),
        apiClient.getSleepCollection({ limit: 1 }),
      ]);
      const rec = (recovery.records?.[0]?.score ?? {}) as any;
      const slp = (sleep.records?.[0]?.score ?? {}) as any;
      const slpRecord = (sleep.records?.[0] ?? {}) as any;

      const durationMs = slpRecord?.score?.stage_summary?.total_in_bed_time_milli ?? null;
      const durationH = durationMs ? (durationMs / 3600000).toFixed(1) : null;

      res.writeHead(200);
      res.end(JSON.stringify({
        name: profile.first_name?.trim(),
        recovery_score: rec.recovery_score ?? null,
        hrv: rec.hrv_rmssd_milli ? Math.round(rec.hrv_rmssd_milli) : null,
        rhr: rec.resting_heart_rate ?? null,
        spo2: rec.spo2_percentage ? parseFloat(rec.spo2_percentage).toFixed(1) : null,
        sleep_efficiency: slp.sleep_efficiency_percentage ? Math.round(slp.sleep_efficiency_percentage) : null,
        sleep_duration_h: durationH,
        strain: rec.strain ?? null,
      }));
    } catch (err: any) {
      res.writeHead(500);
      res.end(JSON.stringify({ error: err.message }));
    }
  } else if (req.url === '/api/strava' && req.method === 'GET') {
    try {
      // Get fresh access token using refresh token (form-encoded)
      const tokenForm = new URLSearchParams();
      tokenForm.append('client_id', process.env.STRAVA_CLIENT_ID!);
      tokenForm.append('client_secret', process.env.STRAVA_CLIENT_SECRET!);
      tokenForm.append('refresh_token', process.env.STRAVA_REFRESH_TOKEN!);
      tokenForm.append('grant_type', 'refresh_token');
      const tokenRes = await axios.post('https://www.strava.com/oauth/token', tokenForm, {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      });
      const accessToken = tokenRes.data.access_token;

      // Fetch last 7 days of activities
      const since = Math.floor((Date.now() - 7 * 24 * 60 * 60 * 1000) / 1000);
      const activitiesRes = await axios.get('https://www.strava.com/api/v3/athlete/activities', {
        headers: { Authorization: `Bearer ${accessToken}` },
        params: { after: since, per_page: 20 },
      });

      const activities = activitiesRes.data;
      const rides = activities.filter((a: any) => a.sport_type === 'Ride' || a.sport_type === 'VirtualRide');

      const totalKm = rides.reduce((sum: number, a: any) => sum + a.distance / 1000, 0);
      const totalElevation = rides.reduce((sum: number, a: any) => sum + a.total_elevation_gain, 0);
      const totalMovingSecs = rides.reduce((sum: number, a: any) => sum + a.moving_time, 0);

      const lastRide = rides[0] ? {
        name: rides[0].name,
        date: rides[0].start_date.split('T')[0],
        distance_km: (rides[0].distance / 1000).toFixed(1),
        moving_time_min: Math.round(rides[0].moving_time / 60),
        elevation_m: Math.round(rides[0].total_elevation_gain),
        avg_speed_kph: (rides[0].average_speed * 3.6).toFixed(1),
        avg_watts: rides[0].average_watts ?? null,
        suffer_score: rides[0].suffer_score ?? null,
      } : null;

      res.writeHead(200);
      res.end(JSON.stringify({
        rides_7d: rides.length,
        total_km_7d: parseFloat(totalKm.toFixed(1)),
        total_elevation_7d: Math.round(totalElevation),
        total_moving_time_h_7d: parseFloat((totalMovingSecs / 3600).toFixed(1)),
        last_ride: lastRide,
        all_rides: rides.map((a: any) => ({
          name: a.name,
          date: a.start_date.split('T')[0],
          distance_km: parseFloat((a.distance / 1000).toFixed(1)),
          moving_time_min: Math.round(a.moving_time / 60),
          elevation_m: Math.round(a.total_elevation_gain),
          avg_speed_kph: parseFloat((a.average_speed * 3.6).toFixed(1)),
          avg_watts: a.average_watts ?? null,
          suffer_score: a.suffer_score ?? null,
        })),
      }));
    } catch (err: any) {
      res.writeHead(500);
      res.end(JSON.stringify({ error: err.message }));
    }
  } else if (req.url === '/api/chat' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', async () => {
      try {
        const { messages, system } = JSON.parse(body);
        const aiRes = await axios.post(
          'https://api.anthropic.com/v1/messages',
          { model: 'claude-sonnet-5-5', thinking: { type: 'between_tools' }, max_tokens: 1024, system, messages },
          { headers: {
            'x-api-key': process.env.ANTHROPIC_API_KEY!,
            'anthropic-version': '2023-06-01',
            'content-type': 'application/json',
          }}
        );
        res.writeHead(200);
        res.end(JSON.stringify(aiRes.data));
      } catch (err: any) {
        res.writeHead(500);
        res.end(JSON.stringify({ error: err.response?.data?.error?.message ?? err.message }));
      }
    });
  } else {
    res.writeHead(404);
    res.end(JSON.stringify({ error: 'Not found' }));
  }
});

httpServer.on('error', (err: any) => {
  if (err.code === 'EADDRINUSE') {
    console.error('Port 3001 busy — another instance is serving; skipping local API.');
  } else {
    throw err;
  }
});
httpServer.listen(3001, '127.0.0.1', () => {
  console.error('WHOOP local API listening on http://localhost:3001');
});
