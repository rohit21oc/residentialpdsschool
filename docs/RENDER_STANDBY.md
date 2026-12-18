# Render = STANDBY (backup) server. MilesWeb = main server.

Dono servers **same MongoDB Atlas + same R2 storage** use karte hain. Render par kuch bhi deploy karne se MilesWeb par
koi asar nahi padta (alag server, alag build). Bas neeche ke niyam follow karo.

## Ek baar ka setup (Render)
1. render.com -> New -> Web Service -> GitHub repo `rohit21oc/residentialpdsschool`, branch `main`.
2. Runtime Node | Build `npm run build` | Start `npm start` | Plan Free.
   (Agar `render.yaml` se Blueprint bana rahe ho to sirf `residentialpdsschool` web service rakho, static site wali service ki zaroorat nahi:
   backend hi website bhi serve karta hai.)
3. Environment Variables: MilesWeb wale `.env` ki **wahi values** (MONGODB_URI, JWT_SECRET, ID_CARD_QR_SECRET, VAPID_*, R2_*, PHONEPE_*, BREVO_*, SMS_*, FIREBASE_*).
   Extra: `NODE_ENV=production`, `NODE_VERSION=22`, aur **`STANDBY_MODE=true`**.
   `PORT` Render khud deta hai, set mat karo.
4. MongoDB Atlas -> Network Access: Render ka outbound IP add karo (Render dashboard -> service -> Connect -> Outbound),
   ya (kam secure) `0.0.0.0/0`. Bina iske "Database unavailable" aayega.
5. Check: `https://<service>.onrender.com/api/health` -> `"status":"UP"`.

## STANDBY_MODE=true kya karta hai
Render par ye scheduled jobs band rehte hain: monthly fee engine, salary generation, PhonePe reconcile sweep.
Warna dono servers ek hi database par ye kaam dobara chalate. MilesWeb par `STANDBY_MODE` set NAHI karna: wahan sab kuch pehle jaisa.

## Zaroori niyam (data safety)
Server startup par poora database memory me load karta hai aur kuch jagah (classes, facilities, gallery, etc.) memory ke
hisaab se records delete bhi karta hai. Isliye:
- **Render ko UptimeRobot/cron se ping NAHI karna.** Wo soya rahega aur jab jagega tab fresh data load karega.
  Pings se wo ghanton purana data memory me lekar baitha rahega.
- **Dono servers par ek saath users/staff ko login mat karwao.** Ek time par ek hi server primary.
- Render par kabhi `RESET_ADMIN_PASSWORD_ON_START`, `ALLOW_JSON_SEED` mat lagao.

## MilesWeb band ho to (failover)
1. Render URL kholo (1 minute me jaagega), `/api/health` check karo.
2. Render env me `STANDBY_MODE` ko `false` karo (ya hata do) -> Save (auto redeploy). Ab fee/salary jobs chalenge.
3. Staff/parents ko Render URL do (ya Cloudflare DNS me domain Render par point karo + Render me Custom Domain add karo).
4. PhonePe webhook URL agar domain se bandha hai to wo domain Render par point hona chahiye.

## MilesWeb wapas aaye (failback)
1. Render par `STANDBY_MODE=true` wapas lagao (redeploy).
2. MilesWeb app Restart karo (taaki wo fresh data load kare), phir domain/users wapas MilesWeb par.
3. Render ko ping/monitor mat do, wo khud so jayega.

Note: mobile app ka purana build Render URL use karta hai, naya build MilesWeb domain. Failover me mobile app ko jis URL se
connect hona hai wo domain-based hona behtar hai (DNS switch se dono ke liye kaam karega).
