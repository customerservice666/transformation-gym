export default async function handler(req, res) {
  const BOT = "9252933192:AAGXm7twWI1hl3Xu8pv0TVyujudEglktnGk";
  const ADMIN = "5787077279";
  
  if (req.method === "GET") return res.status(200).send("OK");
  
  try {
    const d = req.body || {};
    if (d.utr) {
      await fetch(`https://api.telegram.org/bot${BOT}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: ADMIN,
          text: `💰 New Payment\nName: ${d.name}\nUTR: ${d.utr}\nItem: ${d.item}`
        })
      });
    }
    return res.status(200).json({ ok: true });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
