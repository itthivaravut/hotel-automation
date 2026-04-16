// ============================================================
// Google Apps Script: ดึง Reviews จาก Google My Business
// และแจ้งเตือนผ่าน LINE เมื่อ Review ต่ำกว่า 4 ดาว
// ============================================================

// ── การตั้งค่า (แก้ไขค่าเหล่านี้ก่อนใช้งาน) ──────────────────

const CONFIG = {
  // LINE Notify Token (รับได้จาก https://notify-bot.line.me/)
  LINE_NOTIFY_TOKEN: "YOUR_LINE_NOTIFY_TOKEN",

  // Google My Business Account ID และ Location ID
  // หาได้จาก Google My Business API หรือ URL ใน Business Profile Manager
  GMB_ACCOUNT_ID: "accounts/YOUR_ACCOUNT_ID",
  GMB_LOCATION_ID: "locations/YOUR_LOCATION_ID",

  // คะแนนขั้นต่ำ — รีวิวที่ต่ำกว่าหรือเท่ากับค่านี้จะถูกแจ้งเตือน
  MIN_STAR_THRESHOLD: 4,

  // Script Property key สำหรับเก็บ review ที่แจ้งเตือนไปแล้ว
  NOTIFIED_REVIEWS_KEY: "notified_reviews",
};

// ── ฟังก์ชันหลัก (ตั้ง Trigger ให้รันทุก 1 ชั่วโมง) ───────────

function checkGoogleReviews() {
  try {
    const reviews = fetchReviews();
    if (!reviews || reviews.length === 0) {
      Logger.log("ไม่พบรีวิวใหม่");
      return;
    }

    const notifiedIds = getNotifiedReviewIds();
    const lowRatingReviews = reviews.filter((review) => {
      const stars = starRatingToNumber(review.starRating);
      return stars < CONFIG.MIN_STAR_THRESHOLD && !notifiedIds.has(review.reviewId);
    });

    if (lowRatingReviews.length === 0) {
      Logger.log("ไม่มีรีวิวต่ำกว่า " + CONFIG.MIN_STAR_THRESHOLD + " ดาวที่ยังไม่แจ้งเตือน");
      return;
    }

    for (const review of lowRatingReviews) {
      sendLineNotification(review);
      notifiedIds.add(review.reviewId);
    }

    saveNotifiedReviewIds(notifiedIds);
    Logger.log("แจ้งเตือนสำเร็จ " + lowRatingReviews.length + " รีวิว");
  } catch (error) {
    Logger.log("เกิดข้อผิดพลาด: " + error.message);
    sendLineErrorAlert(error.message);
  }
}

// ── ดึงรีวิวจาก Google My Business API ───────────────────────

function fetchReviews() {
  const url =
    "https://mybusiness.googleapis.com/v4/" +
    CONFIG.GMB_ACCOUNT_ID +
    "/" +
    CONFIG.GMB_LOCATION_ID +
    "/reviews?pageSize=50";

  const token = ScriptApp.getOAuthToken();
  const options = {
    method: "GET",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    muteHttpExceptions: true,
  };

  const response = UrlFetchApp.fetch(url, options);
  const statusCode = response.getResponseCode();

  if (statusCode !== 200) {
    throw new Error("API Error " + statusCode + ": " + response.getContentText());
  }

  const data = JSON.parse(response.getContentText());
  return data.reviews || [];
}

// ── แปลง starRating string เป็นตัวเลข ────────────────────────

function starRatingToNumber(starRating) {
  const map = {
    ONE: 1,
    TWO: 2,
    THREE: 3,
    FOUR: 4,
    FIVE: 5,
  };
  return map[starRating] || 0;
}

// ── ส่งแจ้งเตือนผ่าน LINE Notify ────────────────────────────

function sendLineNotification(review) {
  const stars = starRatingToNumber(review.starRating);
  const starEmoji = "⭐".repeat(stars) + "☆".repeat(5 - stars);
  const reviewer = review.reviewer?.displayName || "ไม่ระบุชื่อ";
  const comment = review.comment || "(ไม่มีความคิดเห็น)";
  const createTime = review.createTime
    ? new Date(review.createTime).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" })
    : "ไม่ทราบเวลา";
  const replyUrl =
    "https://business.google.com/reviews/" +
    CONFIG.GMB_LOCATION_ID.replace("locations/", "") +
    "/reply/" +
    review.reviewId;

  const message =
    "\n\n" +
    "🚨 รีวิวคะแนนต่ำ!\n" +
    "━━━━━━━━━━━━━━━\n" +
    "⭐ คะแนน: " + starEmoji + " (" + stars + "/5)\n" +
    "👤 ผู้รีวิว: " + reviewer + "\n" +
    "🕐 เวลา: " + createTime + "\n" +
    "💬 ความคิดเห็น:\n" + comment + "\n" +
    "━━━━━━━━━━━━━━━\n" +
    "🔗 ตอบกลับ: " + replyUrl;

  postToLineNotify(message);
}

function sendLineErrorAlert(errorMessage) {
  const message =
    "\n\n" +
    "⚠️ Google Reviews Script Error\n" +
    "━━━━━━━━━━━━━━━\n" +
    errorMessage;
  postToLineNotify(message);
}

function postToLineNotify(message) {
  const url = "https://notify-api.line.me/api/notify";
  const options = {
    method: "POST",
    headers: {
      Authorization: "Bearer " + CONFIG.LINE_NOTIFY_TOKEN,
    },
    payload: { message: message },
    muteHttpExceptions: true,
  };

  const response = UrlFetchApp.fetch(url, options);
  const statusCode = response.getResponseCode();

  if (statusCode !== 200) {
    throw new Error("LINE Notify Error " + statusCode + ": " + response.getContentText());
  }
}

// ── จัดการ IDs ของรีวิวที่แจ้งเตือนไปแล้ว ─────────────────────

function getNotifiedReviewIds() {
  const props = PropertiesService.getScriptProperties();
  const stored = props.getProperty(CONFIG.NOTIFIED_REVIEWS_KEY);
  if (!stored) return new Set();
  try {
    return new Set(JSON.parse(stored));
  } catch {
    return new Set();
  }
}

function saveNotifiedReviewIds(idSet) {
  const props = PropertiesService.getScriptProperties();
  // เก็บแค่ 500 IDs ล่าสุดเพื่อป้องกัน storage overflow
  const arr = [...idSet].slice(-500);
  props.setProperty(CONFIG.NOTIFIED_REVIEWS_KEY, JSON.stringify(arr));
}

// ── ตั้งค่า Trigger อัตโนมัติ (รันครั้งเดียว) ────────────────

function setupHourlyTrigger() {
  // ลบ trigger เก่าทั้งหมดก่อน
  ScriptApp.getProjectTriggers().forEach((trigger) => {
    if (trigger.getHandlerFunction() === "checkGoogleReviews") {
      ScriptApp.deleteTrigger(trigger);
    }
  });

  // สร้าง trigger ใหม่ให้รันทุก 1 ชั่วโมง
  ScriptApp.newTrigger("checkGoogleReviews")
    .timeBased()
    .everyHours(1)
    .create();

  Logger.log("ตั้งค่า Trigger สำเร็จ — checkGoogleReviews จะรันทุก 1 ชั่วโมง");
}

// ── ทดสอบการส่ง LINE (รันเพื่อเช็ค token) ───────────────────

function testLineNotify() {
  postToLineNotify(
    "\n\n✅ ทดสอบระบบแจ้งเตือน Google Reviews\nระบบพร้อมใช้งานแล้ว!"
  );
  Logger.log("ส่งข้อความทดสอบไปยัง LINE สำเร็จ");
}

// ── ดูรีวิวทั้งหมด (debug) ───────────────────────────────────

function listAllReviews() {
  const reviews = fetchReviews();
  reviews.forEach((review) => {
    Logger.log(
      "[" + review.reviewId + "] " +
      starRatingToNumber(review.starRating) + "⭐ — " +
      (review.reviewer?.displayName || "ไม่ระบุ") +
      " — " + (review.comment || "").substring(0, 80)
    );
  });
}
