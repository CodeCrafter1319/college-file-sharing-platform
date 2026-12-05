const nodemailer = require('nodemailer');

// Setup transporter
// If SMTP_USER and SMTP_PASS are provided in .env, it uses them (e.g. Gmail).
// Otherwise, it creates a mock test account on the fly (Ethereal) which prints a preview link.
const createTransporter = async () => {
  const user = process.env.GMAIL_USER || process.env.SMTP_USER;
  const pass = process.env.GMAIL_APP_PASSWORD || process.env.SMTP_PASS;
  if (user && pass) {
    return nodemailer.createTransport({
      service: 'gmail',
      auth: { user, pass },
    });
  } else {
    // Development mock email
    const testAccount = await nodemailer.createTestAccount();
    return nodemailer.createTransport({
      host: "smtp.ethereal.email",
      port: 587,
      secure: false,
      auth: {
        user: testAccount.user,
        pass: testAccount.pass,
      },
    });
  }
};

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const CATEGORY_LABELS = {
  bug: 'Bug Report',
  feature: 'Feature Suggestion',
  general: 'General Feedback',
};

const sendFeedbackNotificationEmail = async (feedback, screenshotBuffer = null) => {
  try {
    const gmailUser = process.env.GMAIL_USER || process.env.SMTP_USER;
    const toAddress = process.env.FEEDBACK_EMAIL_TO || gmailUser;
    const fromAddress = process.env.FEEDBACK_EMAIL_FROM || gmailUser || 'noreply@fileshare.local';

    if (!toAddress) {
      return { ok: false, error: 'FEEDBACK_EMAIL_TO / GMAIL_USER is not configured' };
    }

    const transporter = await createTransporter();
    const categoryLabel = CATEGORY_LABELS[feedback.category] || 'Feedback';
    const subject = `[FileShare ${categoryLabel}] ${feedback.title}`;

    const rows = [
      ['Submission ID', feedback.referenceId],
      ['Category', categoryLabel],
      ['Title', feedback.title],
      ['Description', feedback.description],
      ['User Email', feedback.email || 'Not provided (Guest)'],
      ['Authenticated User ID', feedback.userId ? String(feedback.userId) : 'Guest'],
    ];

    if (feedback.category === 'bug') {
      rows.push(
        ['Severity', feedback.severity || 'Medium'],
        ['Trying To Do', feedback.tryingToDo || '—'],
        ['Reproduction Steps', feedback.reproductionSteps || '—'],
        ['Expected Behaviour', feedback.expectedBehaviour || '—'],
        ['Actual Behaviour', feedback.actualBehaviour || '—']
      );
    } else if (feedback.category === 'feature') {
      rows.push(
        ['Problem Solved', feedback.featureProblem || '—'],
        ['Use Case / Example', feedback.featureUseCase || '—']
      );
    }

    rows.push(
      ['Browser', feedback.browserInfo || '—'],
      ['Operating System', feedback.operatingSystem || '—'],
      ['Screen', feedback.screenDimensions || '—'],
      ['Route', feedback.currentRoute || '—'],
      ['App Version', feedback.appVersion || '—'],
      ['Screenshot Ref', feedback.screenshotReference || 'None'],
      ['Submitted At', new Date(feedback.createdAt || Date.now()).toISOString()]
    );

    const htmlRows = rows
      .map(
        ([k, v]) => `
          <tr>
            <td style="padding:8px 12px;border-bottom:1px solid #262626;color:#A0A0A0;font-weight:600;width:190px;vertical-align:top;">${escapeHtml(k)}</td>
            <td style="padding:8px 12px;border-bottom:1px solid #262626;color:#FFFFFF;white-space:pre-wrap;word-break:break-word;">${escapeHtml(v)}</td>
          </tr>`
      )
      .join('');

    const html = `
      <div style="background:#090909;color:#FFFFFF;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;padding:24px;">
        <div style="max-width:680px;margin:0 auto;background:#151515;border:1px solid #303030;border-radius:12px;overflow:hidden;">
          <div style="padding:18px 22px;border-bottom:1px solid #303030;background:#1A1A1A;">
            <span style="display:inline-block;padding:3px 10px;border-radius:999px;background:#FF8500;color:#090909;font-size:12px;font-weight:700;margin-bottom:8px;">
              ${escapeHtml(categoryLabel.toUpperCase())}
            </span>
            <h2 style="margin:4px 0 0;font-size:18px;color:#FFFFFF;">${escapeHtml(feedback.title)}</h2>
          </div>
          <table style="width:100%;border-collapse:collapse;font-size:13.5px;">
            ${htmlRows}
          </table>
        </div>
      </div>
    `;

    const mailOptions = {
      from: `"FileShare Feedback" <${fromAddress}>`,
      to: toAddress,
      subject,
      text: rows.map(([k, v]) => `${k}: ${v}`).join('\n'),
      html,
    };

    if (feedback.email) {
      mailOptions.replyTo = feedback.email;
    }

    if (screenshotBuffer && feedback.screenshotMimeType) {
      const ext = feedback.screenshotMimeType.split('/')[1] || 'png';
      mailOptions.attachments = [
        {
          filename: `${feedback.referenceId}-screenshot.${ext}`,
          content: screenshotBuffer,
          contentType: feedback.screenshotMimeType,
        },
      ];
    }

    const info = await transporter.sendMail(mailOptions);
    return { ok: true, messageId: info.messageId || '' };
  } catch (error) {
    console.error('[Feedback Email] Failed to send:', error.message);
    return { ok: false, error: error.message || 'Email delivery failed' };
  }
};

const sendOtpEmail = async (toEmail, otp) => {
  try {
    const transporter = await createTransporter();
    
    const info = await transporter.sendMail({
      from: '"College File Sharing" <noreply@collegefiles.local>',
      to: toEmail,
      subject: "Your Registration OTP",
      text: `Your OTP for registration is: ${otp}. It will expire in 10 minutes.`,
      html: `<div style="font-family: sans-serif; max-width: 500px; margin: 0 auto;">
        <h2>College File Sharing Verification</h2>
        <p>Your one-time password (OTP) for registration is:</p>
        <h1 style="background: #f4f4f5; padding: 10px; border-radius: 5px; text-align: center; letter-spacing: 5px; color: #4f46e5;">${otp}</h1>
        <p>This code will expire in 10 minutes. Do not share it with anyone.</p>
      </div>`
    });

    if (!process.env.SMTP_USER) {
      console.log("\n=======================================================\n");
      console.log(" MOCK EMAIL SENT!\n");
      console.log(" --> YOUR REGISTRATION OTP IS: " + otp + " <--\n");
      console.log(" (View full email here: %s)", nodemailer.getTestMessageUrl(info));
      console.log("\n=======================================================\n");
    }
    
    return true;
  } catch (error) {
    console.error("Error sending email:", error);
    return false;
  }
};

module.exports = { sendOtpEmail, sendFeedbackNotificationEmail };
