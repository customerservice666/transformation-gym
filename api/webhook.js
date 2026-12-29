export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") return res.status(200).end();

  const BOT = "9252933192:AAGXm7twWI1hl3Xu8pv0TVyujudEglktnGk";
  const ADMIN = "5787077279";
  const PROJECT_ID = "transformationfitness-fef6e";
  const API_KEY = "AIzaSyDC9n152_iTtbX8SAlyyMV4S_o7pzuuPUo";

  if (req.method === "GET") {
    const u = new URL(req.url, "https://x.com");
    if (u.searchParams.get("test") === "1") {
      await fetch(`https://api.telegram.org/bot${BOT}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: ADMIN, text: "✅ TEST OK from Vercel Webhook!" })
      });
      return res.status(200).send("TEST SENT");
    }
    return res.status(200).send("OK");
  }

  try {
    const d = req.body || {};

    // ===== 1. PAYMENT REQUEST =====
    if (d.utr) {
      const caption =
        `💰 *NEW PAYMENT REQUEST*\n\n` +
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

      await fetch(`https://api.telegram.org/bot${BOT}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: ADMIN,
          text: caption,
          parse_mode: "Markdown",
          reply_markup: buttons
        })
      });
      return res.status(200).json({ ok: true });
    }

    // ===== 2. ATTENDANCE =====
    if (d.attendance) {
      const caption =
        `📸 *ATTENDANCE MARKED*\n\n` +
        `👤 Name: ${d.name}\n` +
        `📞 Phone: ${d.mobile}\n` +
        `📍 Location: ${d.address || "Unknown"}\n` +
        `📅 Date: ${d.date}\n` +
        `⏰ Time: ${d.time}`;

      await fetch(`https://api.telegram.org/bot${BOT}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: ADMIN,
          text: caption,
          parse_mode: "Markdown"
        })
      });
      return res.status(200).json({ ok: true });
    }

    // ===== 3. APPROVE / REJECT BUTTON CLICK =====
    if (d.callback_query) {
      const cb = d.callback_query;
      const parts = cb.data.split("_");
      const action = parts[0];
      const uid = parts[1];
      const utr = parts.slice(2).join("_");

      await fetch(`https://api.telegram.org/bot${BOT}/answerCallbackQuery`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          callback_query_id: cb.id,
          text: action === "approve" ? "✅ Approved! Membership activate ho rahi hai..." : "❌ Rejected!"
        })
      });

      const statusText = `🔢 UTR: ${utr}\n\n` + (action === "approve" ? "✅ APPROVED by Admin" : "❌ REJECTED by Admin");
      await fetch(`https://api.telegram.org/bot${BOT}/editMessageText`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: ADMIN,
          message_id: cb.message.message_id,
          text: statusText
        })
      });

      // Payments collection fetch karo (UTR se document dhoondhne ke liye)
      const payRes = await fetch(
        `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/payments?key=${API_KEY}`
      );
      const payData = await payRes.json();
      let matchedPayment = null;

      if (payData.documents) {
        for (const p of payData.documents) {
          if (p.fields?.utr?.stringValue === utr) {
            matchedPayment = p;
            break;
          }
        }
      }

      // Payment document ka status update karo
      if (matchedPayment) {
        const payId = matchedPayment.name.split("/").pop();
        const newStatus = action === "approve" ? "approved" : "rejected";
        await fetch(
          `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/payments/${payId}?key=${API_KEY}&updateMask.fieldPaths=status`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ fields: { status: { stringValue: newStatus } } })
          }
        ).catch(() => {});
      }

      // Agar APPROVE hai to membership activate karo
      if (action === "approve" && uid) {
        try {
          // 1. User document fetch karo
          const userRes = await fetch(
            `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/users/${uid}?key=${API_KEY}`
          );
          const userDoc = await userRes.json();
          const userFields = userDoc.fields || {};
          const userMobile = userFields.mobile?.stringValue || "";

          // 2. Plan ka duration nikalo
          let planMonths = 1;
          let itemName = "";

          if (matchedPayment) {
            itemName = matchedPayment.fields?.item?.stringValue || "";
            const pm = matchedPayment.fields?.planMonths;
            if (pm && (pm.integerValue || pm.doubleValue)) {
              planMonths = parseInt(pm.integerValue || pm.doubleValue);
            }
          }

          if (!planMonths || planMonths < 1) {
            if (itemName.includes("1 Year")) planMonths = 12;
            else if (itemName.includes("6 Months")) planMonths = 6;
            else if (itemName.includes("3 Months")) planMonths = 3;
            else planMonths = 1;
          }

          // 3. Expiry date = aaj (approval day) se planMonths mahine baad
          const now = new Date();
          const expiry = new Date(now);
          expiry.setMonth(expiry.getMonth() + planMonths);
          const expiryISO = expiry.toISOString();

          // 4. User ka membership update karo
          await fetch(
            `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/users/${uid}?key=${API_KEY}&updateMask.fieldPaths=membershipActive&updateMask.fieldPaths=membershipExpiry`,
            {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                fields: {
                  membershipActive: { booleanValue: true },
                  membershipExpiry: { stringValue: expiryISO }
                }
              })
            }
          );

          // 5. Referral bonus ₹70 (agar referredBy hai to)
          const referredBy = userFields.referredBy?.stringValue;
          if (referredBy) {
            try {
              const refRes = await fetch(
                `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/users/${referredBy}?key=${API_KEY}`
              );
              const refDoc = await refRes.json();
              if (refDoc.fields) {
                const currentWallet = parseInt(refDoc.fields.wallet?.integerValue || 0);
                await fetch(
                  `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/users/${referredBy}?key=${API_KEY}&updateMask.fieldPaths=wallet`,
                  {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      fields: { wallet: { integerValue: String(currentWallet + 70) } }
                    })
                  }
                );
              }
            } catch (refErr) {}
          }

          // 6. Admin ko confirmation bhejo
          await sendTelegram(
            BOT,
            ADMIN,
            `✅ *MEMBERSHIP ACTIVATED*\n\n` +
            `👤 User: ${userMobile}\n` +
            `🏋️ Plan: ${itemName || planMonths + " Month"}\n` +
            `📅 Expiry: ${expiry.toLocaleDateString("en-IN")}\n` +
            `⏳ Duration: ${planMonths} month(s)`
          );
        } catch (err) {
          await sendTelegram(BOT, ADMIN, `⚠️ Membership activate error: ${err.message}`);
        }
      }

      return res.status(200).json({ ok: true });
    }

    // ===== 4. ADMIN COMMANDS =====
    if (d.message && d.message.text) {
      const text = d.message.text.trim();
      const chatId = d.message.chat.id;
      if (String(chatId) !== ADMIN) return res.status(200).json({ ok: true });

      if (text === "/members") {
        const members = await getCollection("users");
        let msg = `👥 *TOTAL MEMBERS: ${members.length}*\n\n`;
        members.slice(0, 30).forEach((m, i) => {
          const active = m.membershipActive === true || m.membershipActive === "true" ? "✅" : "❌";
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
            const active = m.membershipActive === true || m.membershipActive === "true";
            msg += `👤 *${m.name}*\n` +
                   `📞 ${m.mobile}\n` +
                   `💰 Wallet: ₹${m.wallet || 0}\n` +
                   `🏋️ Membership: ${active ? "✅ Active" : "❌ Inactive"}\n` +
                   `📅 Expiry: ${m.membershipExpiry ? new Date(m.membershipExpiry).toLocaleDateString("en-IN") : "—"}\n` +
                   `👥 Referred By: ${m.referredBy || "—"}\n\n`;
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
      obj[k] = f.stringValue ?? f.integerValue ?? f.doubleValue ?? f.booleanValue ?? null;
    });
    return obj;
  });
}
