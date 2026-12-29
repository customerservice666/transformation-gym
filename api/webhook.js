
export default async function handler(req, res) {
  const BOT = "9252933192:AAGXm7twWI1hl3Xu8pv0TVyujudEglktnGk";
  const ADMIN = "5787077279";

  if (req.method === "GET") return res.status(200).send("OK");

  try {
    const d = req.body || {};

    // ============ 1. PAYMENT REQUEST (Screenshot + Approve/Reject) ============
    if (d.utr) {
      const caption =
        `💰 NEW PAYMENT REQUEST\n\n` +
        `👤 Name: ${d.name}\n` +
        `📞 Phone: ${d.mobile}\n` +
        `🏋️ Item: ${d.item}\n` +
        `🔢 UTR: ${d.utr}`;

      const buttons = {
        inline_keyboard: [[
          { text: "✅ APPROVE", callback_data: `approve_${d.uid}_${d.utr}` },
          { text: "❌ REJECT", callback_data: `reject_${d.uid}_${d.utr}` }
        ]]
      };

      // Agar screenshot hai to FormData se photo bhejo (Telegram format)
      if (d.screenshot && d.screenshot.startsWith("data:image")) {
        try {
          const base64Data = d.screenshot.split(",")[1];
          const buffer = Buffer.from(base64Data, "base64");
          const form = new FormData();
          form.append("chat_id", ADMIN);
          form.append("photo", new Blob([buffer], { type: "image/jpeg" }), "payment.jpg");
          form.append("caption", caption);
          form.append("reply_markup", JSON.stringify(buttons));

          await fetch(`https://api.telegram.org/bot${BOT}/sendPhoto`, {
            method: "POST",
            body: form
          });
        } catch (photoErr) {
          // Agar photo fail ho to text + buttons bhejo
          await fetch(`https://api.telegram.org/bot${BOT}/sendMessage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              chat_id: ADMIN,
              text: caption,
              reply_markup: buttons
            })
          });
        }
      } else {
        await fetch(`https://api.telegram.org/bot${BOT}/sendMessage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: ADMIN,
            text: caption,
            reply_markup: buttons
          })
        });
      }
      return res.status(200).json({ ok: true });
    }

    // ============ 2. ATTENDANCE ============
    if (d.attendance) {
      const caption =
        `📸 ATTENDANCE MARKED\n\n` +
        `👤 Name: ${d.name}\n` +
        `📞 Phone: ${d.mobile}\n` +
        `📍 Location: ${d.address || "Unknown"}\n` +
        `📅 Date: ${d.date}\n` +
        `⏰ Time: ${d.time}`;

      await fetch(`https://api.telegram.org/bot${BOT}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: ADMIN, text: caption })
      });
      return res.status(200).json({ ok: true });
    }

    // ============ 3. TELEGRAM BUTTON CLICK (Approve/Reject) ============
    if (d.callback_query) {
      const cb = d.callback_query;
      const parts = cb.data.split("_");
      const action = parts[0];
      const utr = parts.slice(2).join("_");

      await fetch(`https://api.telegram.org/bot${BOT}/answerCallbackQuery`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          callback_query_id: cb.id,
          text: action === "approve" ? "✅ Approved!" : "❌ Rejected!"
        })
      });

      const statusText = `🔢 UTR: ${utr}\n\n` + (action === "approve" ? "✅ APPROVED by Admin" : "❌ REJECTED by Admin");
      const hasPhoto = cb.message && cb.message.photo && cb.message.photo.length > 0;

      if (hasPhoto) {
        await fetch(`https://api.telegram.org/bot${BOT}/editMessageCaption`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: ADMIN,
            message_id: cb.message.message_id,
            caption: statusText
          })
        });
      } else {
        await fetch(`https://api.telegram.org/bot${BOT}/editMessageText`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: ADMIN,
            message_id: cb.message.message_id,
            text: statusText
          })
        });
      }
      return res.status(200).json({ ok: true });
    }

    // ============ 4. ADMIN COMMANDS ============
    if (d.message && d.message.text) {
      const text = d.message.text.trim();
      const chatId = d.message.chat.id;
      if (String(chatId) !== ADMIN) return res.status(200).json({ ok: true });

      if (text === "/members") {
        const members = await getCollection("users");
        let msg = `👥 *TOTAL MEMBERS: ${members.length}*\n\n`;
        members.slice(0, 30).forEach((m, i) => {
          const active = m.membershipActive ? "✅" : "❌";
          msg += `${i + 1}. ${active} ${m.name} | 📞 ${m.mobile}\n`;
        });
        await sendTelegram(BOT, chatId, msg);
        return res.status(200).json({ ok: true });
      }

      if (text.startsWith("/search ")) {
        const query = text.replace("/search ", "").trim().toLowerCase();
        const members = await getCollection("users");
        const results = members.filter(m =>
          (m.mobile && m.mobile.includes(query)) ||
          (m.name && m.name.toLowerCase().includes(query))
        );
        if (results.length === 0) {
          await sendTelegram(BOT, chatId, "❌ Koi member nahi mila");
        } else {
          let msg = `🔍 *SEARCH RESULTS (${results.length})*\n\n`;
          results.slice(0, 10).forEach(m => {
            msg += `👤 *${m.name}*\n📞 ${m.mobile}\n💰 Wallet: ₹${m.wallet || 0}\n🏋️ Membership: ${m.membershipActive ? "✅ Active" : "❌ Inactive"}\n📅 Expiry: ${m.membershipExpiry ? new Date(m.membershipExpiry).toLocaleDateString("en-IN") : "—"}\n\n`;
          });
          await sendTelegram(BOT, chatId, msg);
        }
        return res.status(200).json({ ok: true });
      }

      if (text === "/pending") {
        const payments = await getCollection("payments");
        const pending = payments.filter(p => p.status === "pending");
        let msg = `⏳ *PENDING PAYMENTS: ${pending.length}*\n\n`;
        pending.slice(0, 10).forEach(p => {
          msg += `👤 ${p.name} | 📞 ${p.mobile}\n🏋️ ${p.item}\n🔢 UTR: ${p.utr}\n\n`;
        });
        await sendTelegram(BOT, chatId, msg);
        return res.status(200).json({ ok: true });
      }

      if (text === "/help" || text === "/start") {
        const msg =
          `🤖 *TF-Gym Admin Bot Commands*\n\n` +
          `/members — Saare members ki list\n` +
          `/search <mobile/naam> — Member dhundo\n` +
          `/pending — Pending payments\n` +
          `/help — Ye menu`;
        await sendTelegram(BOT, chatId, msg);
        return res.status(200).json({ ok: true });
      }
    }

    return res.status(200).json({ ok: true });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}

async function sendTelegram(BOT, chatId, text) {
  await fetch(`https://api.telegram.org/bot${BOT}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text: text, parse_mode: "Markdown" })
  });
}

async function getCollection(collectionName) {
  const PROJECT_ID = "transformationfitness-fef6e";
  const API_KEY = "AIzaSyDC9n152_iTtbX8SAlyyMV4S_o7pzuuPUo";
  const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/${collectionName}?key=${API_KEY}`;
  const res = await fetch(url);
  const data = await res.json();
  if (!data.documents) return [];
  return data.documents.map(doc => {
    const fields = doc.fields || {};
    const obj = {};
    Object.keys(fields).forEach(k => {
      const f = fields[k];
      obj[k] = f.stringValue || f.integerValue || f.booleanValue || f.doubleValue || null;
    });
    return obj;
  });
}
