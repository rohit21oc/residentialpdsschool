import nodemailer, { type Transporter } from 'nodemailer';

export interface EmailSendOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

export interface EmailDispatchResult {
  success: boolean;
  messageId?: string;
  error?: string;
  mocked?: boolean;
  previewOtp?: string;
  timestamp: string;
}

class EmailService {
  private transporter: Transporter | null = null;
  private isConfigured = false;

  constructor() {
    this.initTransporter();
  }

  private initTransporter() {
    const gmailUser = process.env.GMAIL_USER || process.env.SMTP_USER;
    const gmailPass = process.env.GMAIL_APP_PASSWORD || process.env.SMTP_PASS;
    const smtpHost = process.env.SMTP_HOST || (gmailUser?.includes('@gmail.com') ? 'smtp.gmail.com' : undefined);
    const smtpPort = process.env.SMTP_PORT ? parseInt(process.env.SMTP_PORT, 10) : 587;

    if (gmailUser && gmailPass) {
      try {
        this.transporter = nodemailer.createTransport({
          host: smtpHost || 'smtp.gmail.com',
          port: smtpPort,
          secure: smtpPort === 465,
          auth: {
            user: gmailUser,
            pass: gmailPass,
          },
          tls: {
            rejectUnauthorized: false,
          },
        });
        this.isConfigured = true;
        console.log(`[EmailService] SMTP Transporter initialized successfully (${smtpHost || 'smtp.gmail.com'}:${smtpPort}, user: ${gmailUser})`);
      } catch (err: any) {
        console.warn('[EmailService] Failed to initialize SMTP transporter:', err?.message);
        this.transporter = null;
        this.isConfigured = false;
      }
    } else {
      console.log('[EmailService] GMAIL_USER / GMAIL_APP_PASSWORD not set in environment. Running in simulated fallback mode.');
      this.isConfigured = false;
    }
  }

  public getStatus() {
    return {
      configured: this.isConfigured,
      sender: process.env.EMAIL_FROM || process.env.GMAIL_USER || 'no-reply@pradnyaschool.edu.in',
      service: process.env.SMTP_HOST ? 'Custom SMTP' : 'Gmail SMTP',
    };
  }

  public async sendEmail(options: EmailSendOptions): Promise<EmailDispatchResult> {
    const timestamp = new Date().toISOString();
    const fromAddress =
      process.env.EMAIL_FROM ||
      (process.env.GMAIL_USER ? `"RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR" <${process.env.GMAIL_USER}>` : '"RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR" <no-reply@pradnyaschool.edu.in>');

    if (!this.isConfigured || !this.transporter) {
      // Re-check in case env vars were updated at runtime
      this.initTransporter();
    }

    if (this.isConfigured && this.transporter) {
      try {
        const info = await this.transporter.sendMail({
          from: fromAddress,
          to: options.to,
          subject: options.subject,
          html: options.html,
          text: options.text || options.html.replace(/<[^>]+>/g, ' ').trim(),
        });
        console.log(`[EmailService] Email successfully sent to ${options.to} (Message ID: ${info.messageId})`);
        return {
          success: true,
          messageId: info.messageId,
          timestamp,
        };
      } catch (error: any) {
        console.error(`[EmailService] Failed sending email to ${options.to}:`, error?.message || error);
        return {
          success: false,
          error: error?.message || 'SMTP delivery failed. Please verify your Gmail App Password or SMTP settings.',
          timestamp,
        };
      }
    }

    // Simulated fallback for preview / demo environments without SMTP credentials
    console.log(`[EmailService] [Simulated Delivery] To: ${options.to} | Subject: "${options.subject}"`);
    return {
      success: true,
      mocked: true,
      messageId: `sim_${Date.now()}`,
      timestamp,
    };
  }

  /**
   * Template: Password Reset Link Email (Required Official Format)
   */
  public async sendPasswordResetEmail(params: {
    to: string;
    userName: string;
    identifier: string;
    resetUrl: string;
    otpCode?: string;
    schoolName?: string;
    expiresInMinutes?: number;
  }): Promise<EmailDispatchResult> {
    const { to, userName, identifier, resetUrl, otpCode, schoolName = 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR', expiresInMinutes = 15 } = params;

    const subject = `Password Reset - ${schoolName}`;

    const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${subject}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 24px; color: #1e293b; }
    .container { max-width: 580px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
    .header { background: #1e3a8a; padding: 32px 24px; text-align: center; color: #ffffff; }
    .header h1 { margin: 0; font-size: 19px; font-weight: 700; letter-spacing: 0.5px; text-transform: uppercase; }
    .header p { margin: 6px 0 0 0; font-size: 13px; opacity: 0.92; font-weight: 500; }
    .content { padding: 32px 28px; line-height: 1.6; font-size: 14px; color: #334155; }
    .greeting { font-size: 16px; font-weight: 600; color: #0f172a; margin-bottom: 16px; }
    .cta-container { text-align: center; margin: 24px 0 16px 0; }
    .cta-btn { display: inline-block; background-color: #2563eb; color: #ffffff !important; text-decoration: none; padding: 14px 32px; border-radius: 8px; font-weight: 600; font-size: 15px; box-shadow: 0 2px 4px rgba(37,99,235,0.25); }
    .otp-box { background: #f0fdf4; border: 1px dashed #16a34a; border-radius: 8px; padding: 14px; text-align: center; margin: 20px 0; }
    .otp-code { font-size: 24px; font-weight: 700; letter-spacing: 6px; color: #15803d; font-family: monospace; }
    .link-fallback { background: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 16px; font-size: 12px; word-break: break-all; color: #475569; margin: 20px 0; }
    .link-fallback a { color: #2563eb; text-decoration: underline; }
    .details-box { background: #f8fafc; border-left: 4px solid #3b82f6; padding: 14px 16px; border-radius: 0 8px 8px 0; font-size: 13px; margin: 20px 0; }
    .security-notice { background: #fffbeb; border-left: 4px solid #f59e0b; padding: 14px 16px; border-radius: 0 8px 8px 0; font-size: 12px; color: #78350f; margin-top: 24px; line-height: 1.5; }
    .footer { background: #f8fafc; padding: 20px 28px; font-size: 12px; color: #64748b; text-align: center; border-top: 1px solid #e2e8f0; line-height: 1.5; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>${schoolName}</h1>
      <p>School Management Portal</p>
    </div>
    <div class="content">
      <div class="greeting">Dear ${userName},</div>
      <p>A password reset request was received for your school portal account (ID: <strong>${identifier}</strong>).</p>
      
      <div class="cta-container">
        <a href="${resetUrl}" class="cta-btn" target="_blank" rel="noopener noreferrer">Reset Password</a>
      </div>

      ${
        otpCode
          ? `
      <div class="otp-box">
        <div style="font-size: 12px; color: #166534; margin-bottom: 4px; font-weight: 600;">Verification Code (if prompted in the portal):</div>
        <div class="otp-code">${otpCode}</div>
      </div>`
          : ''
      }

      <div class="details-box">
        <strong>Important Details:</strong>
        <ul style="margin: 6px 0 0 0; padding-left: 18px;">
          <li>This link and code will expire in <strong>${expiresInMinutes} minutes</strong>.</li>
          <li>This is a single-use secure reset request. Once used, it cannot be reused.</li>
          <li>If you did not request this password reset, please ignore this email or contact the school administration immediately.</li>
        </ul>
      </div>

      <div class="link-fallback">
        If the button above does not work, copy and paste this link into your browser:<br>
        <a href="${resetUrl}" target="_blank" rel="noopener noreferrer">${resetUrl}</a>
      </div>

      <div class="security-notice">
        <strong>Security Notice:</strong> Never share this code or link with anyone. School staff will never ask for your password.
      </div>
    </div>
    <div class="footer">
      &copy; ${new Date().getFullYear()} ${schoolName}. All rights reserved.<br>
      Automated Institutional Security Notification &bull; Do not reply to this email.
    </div>
  </div>
</body>
</html>
    `;

    const text = `
${schoolName}
School Management Portal

Dear ${userName},

A password reset request was received for your school portal account (ID: ${identifier}).

To reset your password, please open the following link in your browser:
${resetUrl}

This link will expire in ${expiresInMinutes} minutes.
If you did not request this password reset, please ignore this email or contact the school administration immediately.

Security note:
Never share this link with anyone.
School staff will never ask for your password.
    `.trim();

    return this.sendEmail({
      to,
      subject,
      html,
      text,
    });
  }

  /**
   * Template: Password Successfully Changed Confirmation
   */
  public async sendPasswordChangedConfirmation(params: {
    to: string;
    userName: string;
    identifier: string;
    schoolName: string;
    portalUrl: string;
  }): Promise<EmailDispatchResult> {
    const { to, userName, identifier, schoolName, portalUrl } = params;

    const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f1f5f9; margin: 0; padding: 24px; color: #1e293b; }
    .container { max-width: 580px; margin: 0 auto; background: #ffffff; border-radius: 16px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
    .header { background: linear-gradient(135deg, #059669 0%, #047857 100%); padding: 32px 24px; text-align: center; color: #ffffff; }
    .header h1 { margin: 0; font-size: 20px; font-weight: 700; }
    .content { padding: 32px 28px; line-height: 1.6; font-size: 14px; }
    .badge-success { background: #d1fae5; color: #065f46; padding: 8px 16px; border-radius: 20px; font-weight: 700; font-size: 13px; display: inline-block; margin-bottom: 16px; }
    .cta-btn { display: inline-block; background: #059669; color: #ffffff !important; text-decoration: none; padding: 12px 28px; border-radius: 10px; font-weight: 600; font-size: 14px; margin-top: 16px; }
    .details-table { width: 100%; border-collapse: collapse; margin: 16px 0; background: #f8fafc; border-radius: 8px; overflow: hidden; }
    .details-table td { padding: 10px 14px; border-bottom: 1px solid #e2e8f0; font-size: 13px; }
    .details-table td:first-child { color: #64748b; width: 40%; font-weight: 600; }
    .security-notice { background: #fffbeb; border-left: 4px solid #f59e0b; padding: 14px; border-radius: 6px; font-size: 12px; color: #92400e; margin-top: 24px; }
    .footer { background: #f8fafc; padding: 20px 28px; font-size: 12px; color: #64748b; text-align: center; border-top: 1px solid #e2e8f0; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>${schoolName}</h1>
      <p>Password Update Confirmation</p>
    </div>
    <div class="content">
      <div class="badge-success">&#10003; Password Updated Successfully</div>
      <p>Hello <strong>${userName}</strong>,</p>
      <p>Your password for the <strong>${schoolName}</strong> ERP Portal has been updated successfully.</p>
      
      <table class="details-table">
        <tr><td>Account Holder</td><td><strong>${userName}</strong></td></tr>
        <tr><td>User / Login ID</td><td><strong style="font-family: monospace;">${identifier}</strong></td></tr>
        <tr><td>Updated On</td><td>${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</td></tr>
        <tr><td>Status</td><td><span style="color: #059669; font-weight: 700;">Active</span></td></tr>
      </table>

      <p style="text-align: center; margin: 20px 0;">
        <a href="${portalUrl}" class="cta-btn" target="_blank">Log In to Portal &rarr;</a>
      </p>

      <div class="security-notice">
        <strong>Important Security Alert:</strong> If you did NOT perform this password change or authorize an administrator to do so, please contact the school office or IT administrator immediately to secure your account.
      </div>
    </div>
    <div class="footer">
      &copy; ${new Date().getFullYear()} ${schoolName}. All rights reserved.<br>
      Automated authentication alert.
    </div>
  </div>
</body>
</html>
    `;

    return this.sendEmail({
      to,
      subject: `[${schoolName}] Security Alert: Your Password Was Successfully Updated`,
      html,
    });
  }

  /**
   * Template: Account Created Welcome Email with Login Details
   */
  public async sendAccountWelcomeEmail(params: {
    to: string;
    userName: string;
    roleName: string;
    identifier: string;
    temporaryPassword?: string;
    portalUrl: string;
    schoolName: string;
    instructions?: string;
  }): Promise<EmailDispatchResult> {
    const { to, userName, roleName, identifier, temporaryPassword, portalUrl, schoolName, instructions } = params;

    const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f1f5f9; margin: 0; padding: 24px; color: #1e293b; }
    .container { max-width: 580px; margin: 0 auto; background: #ffffff; border-radius: 16px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
    .header { background: linear-gradient(135deg, #1e3a8a 0%, #3b82f6 100%); padding: 32px 24px; text-align: center; color: #ffffff; }
    .header h1 { margin: 0; font-size: 20px; font-weight: 700; }
    .content { padding: 32px 28px; line-height: 1.6; font-size: 14px; }
    .cred-box { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 12px; padding: 20px; margin: 20px 0; }
    .cred-row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px dashed #e2e8f0; font-size: 13px; }
    .cred-row:last-child { border-bottom: none; }
    .cta-btn { display: inline-block; background: #1e3a8a; color: #ffffff !important; text-decoration: none; padding: 12px 28px; border-radius: 10px; font-weight: 600; font-size: 14px; margin-top: 16px; }
    .security-notice { background: #eff6ff; border-left: 4px solid #3b82f6; padding: 14px; border-radius: 6px; font-size: 12px; color: #1e40af; margin-top: 24px; }
    .footer { background: #f8fafc; padding: 20px 28px; font-size: 12px; color: #64748b; text-align: center; border-top: 1px solid #e2e8f0; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>${schoolName}</h1>
      <p>Welcome to the School ERP Portal</p>
    </div>
    <div class="content">
      <p>Dear <strong>${userName}</strong>,</p>
      <p>Your institutional portal account as <strong>${roleName}</strong> has been successfully provisioned. You can now access your dashboard, attendance, timetable, results, and administrative communications.</p>
      
      <div class="cred-box">
        <div style="font-weight: 700; font-size: 14px; color: #1e3a8a; margin-bottom: 10px;">Your Official Login Credentials:</div>
        <table style="width: 100%; border-collapse: collapse;">
          <tr>
            <td style="padding: 6px 0; color: #64748b;">Portal Web Address:</td>
            <td style="padding: 6px 0; text-align: right;"><a href="${portalUrl}" style="color: #2563eb; text-decoration: none; font-weight: 600;">Open Portal</a></td>
          </tr>
          <tr>
            <td style="padding: 6px 0; color: #64748b;">User / Login ID:</td>
            <td style="padding: 6px 0; text-align: right;"><strong style="font-family: monospace; font-size: 14px; background: #e2e8f0; padding: 2px 6px; border-radius: 4px;">${identifier}</strong></td>
          </tr>
          ${
            temporaryPassword
              ? `
          <tr>
            <td style="padding: 6px 0; color: #64748b;">Temporary Password:</td>
            <td style="padding: 6px 0; text-align: right;"><strong style="font-family: monospace; font-size: 14px; background: #fef08a; color: #854d0e; padding: 2px 6px; border-radius: 4px;">${temporaryPassword}</strong></td>
          </tr>
          `
              : `
          <tr>
            <td style="padding: 6px 0; color: #64748b;">Access Mode:</td>
            <td style="padding: 6px 0; text-align: right;"><strong>${roleName === 'Student' ? 'Admission No. + DOB (DD-MM-YYYY)' : roleName === 'Parent' ? 'Registered Mobile + DOB or Password' : 'Password Login'}</strong></td>
          </tr>
          `
          }
          <tr>
            <td style="padding: 6px 0; color: #64748b;">Assigned Role:</td>
            <td style="padding: 6px 0; text-align: right;"><strong>${roleName}</strong></td>
          </tr>
        </table>
      </div>

      ${
        instructions
          ? `<p style="font-size: 13px; color: #475569; background: #f8fafc; padding: 12px; border-radius: 8px;">${instructions}</p>`
          : ''
      }

      <p style="text-align: center; margin: 20px 0;">
        <a href="${portalUrl}" class="cta-btn" target="_blank">Access School Portal &rarr;</a>
      </p>

      <div class="security-notice">
        <strong>Security Notice:</strong> Upon your first sign-in, we recommend reviewing your profile details and updating your password under <em>My Profile &rarr; Change Password</em>. Never share your credentials with unauthorized individuals.
      </div>
    </div>
    <div class="footer">
      &copy; ${new Date().getFullYear()} ${schoolName}. All rights reserved.<br>
      Institutional IT & Admissions Cell.
    </div>
  </div>
</body>
</html>
    `;

    return this.sendEmail({
      to,
      subject: `[${schoolName}] Welcome! Your Portal Login Details (${identifier})`,
      html,
    });
  }

  /**
   * Template: Admin Generated Temporary Password
   */
  public async sendTemporaryPasswordEmail(params: {
    to: string;
    userName: string;
    roleName: string;
    identifier: string;
    temporaryPassword: string;
    portalUrl: string;
    schoolName: string;
  }): Promise<EmailDispatchResult> {
    const { to, userName, roleName, identifier, temporaryPassword, portalUrl, schoolName } = params;

    const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f1f5f9; margin: 0; padding: 24px; color: #1e293b; }
    .container { max-width: 580px; margin: 0 auto; background: #ffffff; border-radius: 16px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
    .header { background: linear-gradient(135deg, #4338ca 0%, #3730a3 100%); padding: 32px 24px; text-align: center; color: #ffffff; }
    .header h1 { margin: 0; font-size: 20px; font-weight: 700; }
    .content { padding: 32px 28px; line-height: 1.6; font-size: 14px; }
    .temp-box { background: #fefce8; border: 2px dashed #ca8a04; border-radius: 12px; padding: 20px; text-align: center; margin: 20px 0; }
    .temp-pass { font-family: monospace; font-size: 24px; font-weight: 700; color: #854d0e; letter-spacing: 2px; }
    .cta-btn { display: inline-block; background: #4338ca; color: #ffffff !important; text-decoration: none; padding: 12px 28px; border-radius: 10px; font-weight: 600; font-size: 14px; margin-top: 16px; }
    .details-table { width: 100%; border-collapse: collapse; margin: 16px 0; background: #f8fafc; border-radius: 8px; overflow: hidden; }
    .details-table td { padding: 10px 14px; border-bottom: 1px solid #e2e8f0; font-size: 13px; }
    .details-table td:first-child { color: #64748b; width: 40%; font-weight: 600; }
    .security-notice { background: #fef2f2; border-left: 4px solid #ef4444; padding: 14px; border-radius: 6px; font-size: 12px; color: #991b1b; margin-top: 24px; }
    .footer { background: #f8fafc; padding: 20px 28px; font-size: 12px; color: #64748b; text-align: center; border-top: 1px solid #e2e8f0; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>${schoolName}</h1>
      <p>Administrative Password Reset</p>
    </div>
    <div class="content">
      <p>Hello <strong>${userName}</strong>,</p>
      <p>A school administrator has issued a new temporary password for your account.</p>
      
      <table class="details-table">
        <tr><td>User Name</td><td><strong>${userName}</strong></td></tr>
        <tr><td>Role</td><td><strong>${roleName}</strong></td></tr>
        <tr><td>Login User ID</td><td><strong style="font-family: monospace;">${identifier}</strong></td></tr>
        <tr><td>Issued Time</td><td>${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</td></tr>
      </table>

      <div class="temp-box">
        <div style="font-size: 12px; font-weight: 600; text-transform: uppercase; color: #854d0e; margin-bottom: 6px;">Your Temporary Password</div>
        <div class="temp-pass">${temporaryPassword}</div>
        <p style="font-size: 12px; color: #713f12; margin: 8px 0 0 0;">Use this password to log in immediately.</p>
      </div>

      <p style="text-align: center; margin: 20px 0;">
        <a href="${portalUrl}" class="cta-btn" target="_blank">Sign In Now &rarr;</a>
      </p>

      <div class="security-notice">
        <strong>Security Notice:</strong> Please sign in and change this temporary password immediately from your profile settings. Do not share this password with any unauthorized persons.
      </div>
    </div>
    <div class="footer">
      &copy; ${new Date().getFullYear()} ${schoolName}. All rights reserved.<br>
      Automated credential transmission.
    </div>
  </div>
</body>
</html>
    `;

    return this.sendEmail({
      to,
      subject: `[${schoolName}] Temporary Password Generated for Your Account`,
      html,
    });
  }
}

export const emailService = new EmailService();
