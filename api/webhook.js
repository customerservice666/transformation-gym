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

    // ===== 1. PAYMENT REQUEST (From App) =====
    if (d.utr) {
      const caption =
        `💰 *NEW PAYMENT REQUEST*\n\n` +
        `👤 Name: ${d.name}\n` +
        `📞 Phone: ${d.mobile}\n` +
        `🏋️ Item: ${d.item}\n` +
        `🔢 UTR: ${d.utr}\n\n` +
        `👉 Approve: /approve ${d.mobile}\n` +
        `👉 Reject: /reject ${d.mobile}`;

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

    // ===== 2. ATTENDANCE (From App) =====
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

    // ===== 3. INLINE BUTTON CLICK (Approve/Reject) =====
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

      await processApproval(action, uid, utr);

      if (cb.message && cb.message.message_id) {
        await fetch(`https://api.telegram.org/bot${BOT}/editMessageReplyMarkup`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: ADMIN,
            message_id: cb.message.message_id,
            reply_markup: { inline_keyboard: [] }
          })
        }).catch(() => {});
      }

      return res.status(200).json({ ok: true });
    }

    // ===== 4. ADMIN TELEGRAM COMMANDS =====
    if (d.message && d.message.text) {
      const text = d.message.text.trim();
      const chatId = d.message.chat.id;
      if (String(chatId) !== ADMIN) return res.status(200).json({ ok: true });

      // ✅ /approve <mobile> [months]
      if (text.startsWith("/approve ")) {
        const args = text.split(" ").filter(Boolean);
        const mobile = args[1];
        const forceMonths = args[2] ? parseInt(args[2]) : null;

        if (!mobile || mobile.length !== 10) {
          await sendTelegram(BOT, chatId, "❌ Sahi mobile number daalo:\n`/approve 9540078083`");
          return res.status(200).json({ ok: true });
        }

        await approveByMobile(mobile, forceMonths, chatId);
        return res.status(200).json({ ok: true });
      }

      // ❌ /reject <mobile>
      if (text.startsWith("/reject ")) {
        const args = text.split(" ").filter(Boolean);
        const mobile = args[1];

        if (!mobile || mobile.length !== 10) {
          await sendTelegram(BOT, chatId, "❌ Sahi mobile number daalo:\n`/reject 9540078083`");
          return res.status(200).json({ ok: true });
        }

        await rejectByMobile(mobile, chatId);
        return res.status(200).json({ ok: true });
      }

      // ➖ /minus <mobile> [months]  (Membership hatane ya kam karne ke liye)
      if (text.startsWith("/minus ")) {
        const args = text.split(" ").filter(Boolean);
        const mobile = args[1];
        const minusMonths = args[2] ? parseInt(args[2]) : 0;

        if (!mobile || mobile.length !== 10) {
          await sendTelegram(BOT, chatId, "❌ Sahi mobile number daalo:\n`/minus 9540078083` (pura hatane ke liye)\nya `/minus 9540078083 1` (1 mahina kam karne ke liye)");
          return res.status(200).json({ ok: true });
        }

        await minusByMobile(mobile, minusMonths, chatId);
        return res.status(200).json({ ok: true });
      }

      // 👥 /members
      if (text === "/members") {
        const members = await getCollection("users", 20);
        let msg = `👥 *TOTAL MEMBERS: ${members.length}*\n\n`;
        members.slice(0, 20).forEach((m, i) => {
          const active = m.membershipActive === true || m.membershipActive === "true" ? "✅" : "❌";
          const exp = m.membershipExpiry ? new Date(m.membershipExpiry).toLocaleDateString("en-IN") : "—";
          msg += `${i + 1}. ${active} ${m.name} | 📞 ${m.mobile}\n   Expiry: ${exp}\n`;
        });
        await sendTelegram(BOT, chatId, msg);
        return res.status(200).json({ ok: true });
      }

      // ⏳ /pending
      if (text === "/pending") {
        const payments = await getCollection("payments", 50);
        const allPending = payments.filter(p => p.status === "pending");
        const latestPending = allPending
          .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""))
          .slice(0, 5);

        if (latestPending.length === 0) {
          await sendTelegram(BOT, chatId, "✅ Koi pending payment nahi hai!");
          return res.status(200).json({ ok: true });
        }

        let msg = `⏳ *PENDING PAYMENTS: ${allPending.length}* (Latest 5)\n\n`;
        latestPending.forEach((p, i) => {
          msg += `${i + 1}. 👤 ${p.name} | 📞 ${p.mobile}\n🏋️ ${p.item}\n🔢 UTR: ${p.utr}\n\n`;
        });
        msg += `👉 Approve: /approve <mobile>\n👉 Reject: /reject <mobile>`;
        await sendTelegram(BOT, chatId, msg);
        return res.status(200).json({ ok: true });
      }

      // 🔍 /search <mobile/naam>
      if (text.startsWith("/search ")) {
        const query = text.replace("/search ", "").trim().toLowerCase();
        const members = await getCollection("users", 20);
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
            msg += `👤 *${m.name}*\n📞 ${m.mobile}\n💰 Wallet: ₹${m.wallet || 0}\n🏋️ Membership: ${active ? "✅ Active" : "❌ Inactive"}\n📅 Expiry: ${m.membershipExpiry ? new Date(m.membershipExpiry).toLocaleDateString("en-IN") : "—"}\n\n`;
          });
          await sendTelegram(BOT, chatId, msg);
        }
        return res.status(200).json({ ok: true });
      }

      // ❓ /help ya /start
      if (text === "/help" || text === "/start") {
        const msg =
          `🤖 *TF-Gym Admin Bot Commands*\n\n` +
          `/members — Saare members ki list\n` +
          `/pending — Pending payments\n` +
          `/approve <mobile> — Membership activate karo\n` +
          `/reject <mobile> — Payment reject karo\n` +
          `/minus <mobile> — Membership turant band karo\n` +
          `/minus <mobile> <months> — Expiry se mahine kam karo\n` +
          `/search <mobile/naam> — Member dhundo\n` +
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

// ==========================================
// MOBILE NUMBER SE APPROVE KARNE WALA FUNCTION
// ==========================================
async function approveByMobile(mobile, forceMonths, chatId) {
  const BOT = "9252933192:AAGXm7twWI1hl3Xu8pv0TVyujudEglktnGk";
  const PROJECT_ID = "transformationfitness-fef6e";
  const API_KEY = "AIzaSyDC9n152_iTtbX8SAlyyMV4S_o7pzuuPUo";

  const users = await getCollection("users", 50);
  const user = users.find(u => String(u.mobile) === String(mobile));
  if (!user) {
    await sendTelegram(BOT, chatId, `❌ Mobile ${mobile} ka koi user nahi mila!`);
    return;
  }

  const payments = await getCollection("payments", 50);
  const userPayments = payments
    .filter(p => String(p.mobile) === String(mobile) && p.status === "pending")
    .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));

  let planMonths = forceMonths || 1;
  let itemName = `${planMonths} Month Plan`;
  let matchedPayment = null;

  if (userPayments.length > 0) {
    matchedPayment = userPayments[0];
    itemName = matchedPayment.item || itemName;
    if (!forceMonths) {
      if (itemName.includes("1 Year")) planMonths = 12;
      else if (itemName.includes("6 Months")) planMonths = 6;
      else if (itemName.includes("3 Months")) planMonths = 3;
      else planMonths = 1;
    }
  } else if (!forceMonths) {
    await sendTelegram(BOT, chatId, `⚠️ ${mobile} ka koi pending payment nahi mila.\nDirect membership ke liye mahine likho:\n/approve ${mobile} 1`);
    return;
  }

  if (matchedPayment && matchedPayment._id) {
    await fetch(
      `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/payments/${matchedPayment._id}?key=${API_KEY}&updateMask.fieldPaths=status`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fields: { status: { stringValue: "approved" } } })
      }
    ).catch(() => {});
  }

  const now = new Date();
  const expiry = new Date(now);
  expiry.setMonth(expiry.getMonth() + planMonths);
  const expiryISO = expiry.toISOString();

  if (user._id) {
    const patchRes = await fetch(
      `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/users/${user._id}?key=${API_KEY}&updateMask.fieldPaths=membershipActive&updateMask.fieldPaths=membershipExpiry`,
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
    const patchData = await patchRes.json();
    if (patchData.error) {
      await sendTelegram(BOT, chatId, `⚠️ Firestore Error: ${patchData.error.message}`);
      return;
    }
  }

  if (user.referredBy) {
    const refUser = users.find(u => String(u.mobile) === String(user.referredBy) || u._id === String(user.referredBy));
    if (refUser && refUser._id) {
      const newWallet = parseInt(refUser.wallet || 0) + 70;
      await fetch(
        `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/users/${refUser._id}?key=${API_KEY}&updateMask.fieldPaths=wallet`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fields: { wallet: { integerValue: String(newWallet) } } })
        }
      ).catch(() => {});
    }
  }

  await sendTelegram(
    BOT,
    chatId,
    `✅ *MEMBERSHIP ACTIVATED*\n\n` +
    `👤 Name: ${user.name}\n` +
    `📞 Mobile: ${user.mobile}\n` +
    `🏋️ Plan: ${itemName}\n` +
    `📅 Approval Date: ${now.toLocaleDateString("en-IN")}\n` +
    `⏳ Expiry Date: ${expiry.toLocaleDateString("en-IN")}\n` +
    `🗓 Duration: ${planMonths} month(s)`
  );
}

// ==========================================
// MOBILE NUMBER SE REJECT KARNE WALA FUNCTION
// ==========================================
async function rejectByMobile(mobile, chatId) {
  const BOT = "9252933192:AAGXm7twWI1hl3Xu8pv0TVyujudEglktnGk";
  const PROJECT_ID = "transformationfitness-fef6e";
  const API_KEY = "AIzaSyDC9n152_iTtbX8SAlyyMV4S_o7pzuuPUo";

  const payments = await getCollection("payments", 50);
  const userPending = payments
    .filter(p => String(p.mobile) === String(mobile) && p.status === "pending")
    .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));

  if (userPending.length === 0) {
    await sendTelegram(BOT, chatId, `❌ ${mobile} ka koi pending payment nahi hai.`);
    return;
  }

  let count = 0;
  for (const p of userPending) {
    if (p._id) {
      await fetch(
        `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/payments/${p._id}?key=${API_KEY}&updateMask.fieldPaths=status`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fields: { status: { stringValue: "rejected" } } })
        }
      ).catch(() => {});
      count++;
    }
  }

  await sendTelegram(BOT, chatId, `❌ *REJECTED*\n\n📞 Mobile: ${mobile}\nPending payments rejected: ${count}`);
}

// ==========================================
// MEMBERSHIP MINUS / CANCEL KARNE WALA FUNCTION
// ==========================================
async function minusByMobile(mobile, minusMonths, chatId) {
  const BOT = "9252933192:AAGXm7twWI1hl3Xu8pv0TVyujudEglktnGk";
  const PROJECT_ID = "transformationfitness-fef6e";
  const API_KEY = "AIzaSyDC9n152_iTtbX8SAlyyMV4S_o7pzuuPUo";

  const users = await getCollection("users", 50);
  const user = users.find(u => String(u.mobile) === String(mobile));
  if (!user) {
    await sendTelegram(BOT, chatId, `❌ Mobile ${mobile} ka koi user nahi mila!`);
    return;
  }

  if (!user.membershipActive || !user.membershipExpiry) {
    await sendTelegram(BOT, chatId, `⚠️ ${user.name} (${mobile}) ka koi active membership hi nahi hai.`);
    return;
  }

  const currentExpiry = new Date(user.membershipExpiry);
  let newActive = false;
  let newExpiryISO = "";

  if (minusMonths && minusMonths > 0) {
    // Expiry se mahine kam karo
    const newExpiry = new Date(currentExpiry);
    newExpiry.setMonth(newExpiry.getMonth() - minusMonths);
    newExpiryISO = newExpiry.toISOString();
    newActive = newExpiry > new Date();
  } else {
    // Pura membership cancel
    newActive = false;
    newExpiryISO = "";
  }

  if (user._id) {
    await fetch(
      `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/users/${user._id}?key=${API_KEY}&updateMask.fieldPaths=membershipActive&updateMask.fieldPaths=membershipExpiry`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fields: {
            membershipActive: { booleanValue: newActive },
            membershipExpiry: { stringValue: newExpiryISO }
          }
        })
      }
    ).catch(() => {});
  }

  if (minusMonths && minusMonths > 0) {
    await sendTelegram(
      BOT,
      chatId,
      `➖ *MEMBERSHIP MINUS*\n\n` +
      `👤 ${user.name} (${user.mobile})\n` +
      `➖ ${minusMonths} month(s) kam kiye gaye\n` +
      `📅 Nayi Expiry: ${newExpiryISO ? new Date(newExpiryISO).toLocaleDateString("en-IN") : "—"}\n` +
      `🏋️ Status: ${newActive ? "✅ Active" : "❌ Expired/Cancelled"}`
    );
  } else {
    await sendTelegram(
      BOT,
      chatId,
      `➖ *MEMBERSHIP CANCELLED*\n\n` +
      `👤 ${user.name} (${user.mobile})\n` +
      `❌ Membership ab Inactive kar di gayi hai.`
    );
  }
}

// ==========================================
// INLINE BUTTON APPROVE/REJECT PROCESSOR
// ==========================================
async function processApproval(action, uid, utr) {
  const BOT = "9252933192:AAGXm7twWI1hl3Xu8pv0TVyujudEglktnGk";
  const ADMIN = "5787077279";
  const PROJECT_ID = "transformationfitness-fef6e";
  const API_KEY = "AIzaSyDC9n152_iTtbX8SAlyyMV4S_o7pzuuPUo";

  const payments = await getCollection("payments", 50);
  const matchedPayment = payments.find(p => p.utr === utr && p.status === "pending");

  if (matchedPayment && matchedPayment._id) {
    const newStatus = action === "approve" ? "approved" : "rejected";
    await fetch(
      `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/payments/${matchedPayment._id}?key=${API_KEY}&updateMask.fieldPaths=status`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fields: { status: { stringValue: newStatus } } })
      }
    ).catch(() => {});
  }

  if (action === "approve" && uid) {
    const users = await getCollection("users", 50);
    const user = users.find(u => u._id === uid);
    if (!user) return;

    let planMonths = 1;
    let itemName = "";
    if (matchedPayment) {
      itemName = matchedPayment.item || "";
      if (itemName.includes("1 Year")) planMonths = 12;
      else if (itemName.includes("6 Months")) planMonths = 6;
      else if (itemName.includes("3 Months")) planMonths = 3;
      else planMonths = 1;
    }

    const now = new Date();
    const expiry = new Date(now);
    expiry.setMonth(expiry.getMonth() + planMonths);

    await fetch(
      `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/users/${uid}?key=${API_KEY}&updateMask.fieldPaths=membershipActive&updateMask.fieldPaths=membershipExpiry`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fields: {
            membershipActive: { booleanValue: true },
            membershipExpiry: { stringValue: expiry.toISOString() }
          }
        })
      }
    ).catch(() => {});

    await sendTelegram(
      BOT,
      ADMIN,
      `✅ *MEMBERSHIP ACTIVATED*\n\n👤 ${user.name}\n📞 ${user.mobile}\n🏋️ ${itemName}\n📅 Expiry: ${expiry.toLocaleDateString("en-IN")}`
    );
  }
}

// ==========================================
// HELPER FUNCTIONS
// ==========================================
async function sendTelegram(BOT, chatId, text) {
  await fetch(`https://api.telegram.org/bot${BOT}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text: text, parse_mode: "Markdown" })
  });
}

async function getCollection(collectionName, limit = 50) {
  const PROJECT_ID = "transformationfitness-fef6e";
  const API_KEY = "AIzaSyDC9n152_iTtbX8SAlyyMV4S_o7pzuuPUo";
  const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/${collectionName}?key=${API_KEY}&pageSize=${limit}`;
  const res = await fetch(url);
  const data = await res.json();
  if (!data.documents) return [];
  return data.documents.map(doc => {
    const fields = doc.fields || {};
    const obj = { _id: doc.name.split("/").pop() };
    Object.keys(fields).forEach(k => {
      const f = fields[k];
      obj[k] = f.stringValue ?? f.integerValue ?? f.doubleValue ?? f.booleanValue ?? null;
    });
    return obj;
  });
}
