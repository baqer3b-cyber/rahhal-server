const express = require("express");
const cors = require("cors");

const app = express();
app.use(cors());
app.use(express.json());

const RESEND_API_KEY =
  process.env.RESEND_API_KEY || "process.env.RESEND_API_KEY";
const PORT = process.env.PORT || 3000;

app.get("/", (req, res) => {
  res.status(200).send("Rahhal OTP Server is running!");
});

app.post("/api/send-otp", async (req, res) => {
  const { userRegisteredEmail, otpCode } = req.body;

  if (!userRegisteredEmail || !otpCode) {
    return res
      .status(400)
      .json({ error: "userRegisteredEmail و otpCode مطلوبان" });
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: "onboarding@resend.dev",
        to: ["baqer3b@gmail.com"],
        subject: "رمز التحقق الخاص بحسابك (OTP)",
        html: `
          <div dir="rtl" style="font-family: Tahoma, Arial, sans-serif; padding: 20px; border: 1px solid #e5e7eb; border-radius: 10px; max-width: 500px;">
            <h2 style="color: #1e3a8a;">مرحباً بك في تطبيق رحّال!</h2>
            <p>تم طلب تسجيل حساب جديد باستخدام البريد: <b>${userRegisteredEmail}</b></p>
            <p>رمز التحقق الخاص بك لإتمام التسجيل هو:</p>
            <div style="background-color: #f3f4f6; padding: 15px; text-align: center; border-radius: 8px; margin: 20px 0;">
              <span style="font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #2563eb;">${otpCode}</span>
            </div>
            <p style="color: #6b7280; font-size: 13px;">إذا لم تقم بطلب هذا الرمز، يرجى تجاهل هذه الرسالة.</p>
          </div>
        `,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      console.error("❌ خطأ من Resend:", data);
      return res.status(response.status).json({ ok: false, error: data });
    }

    console.log("✅ تم إرسال OTP بنجاح:", data.id);
    return res.status(200).json({ ok: true, id: data.id });
  } catch (err) {
    console.error("⚠️ خطأ في الخادم:", err);
    return res.status(500).json({ ok: false, error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`🚀 خادم OTP يعمل على http://localhost:${PORT}`);
});