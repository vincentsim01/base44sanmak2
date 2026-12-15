import { Resend } from 'resend';

export async function sendEmail({ to, subject, html }) {
  if (!process.env.RESEND_API_KEY) {
    console.error('RESEND_API_KEY is missing');
    return { success: false };
  }

  const resend = new Resend(process.env.RESEND_API_KEY);

  const { data, error } = await resend.emails.send({
    from: process.env.EMAIL_FROM || 'Sanmak <onboarding@resend.dev>',
    to: [to],
    subject,
    html,
  });

  if (error) {
    console.error('Email sending failed:', error);
    return { success: false, error };
  }

  console.log('Email sent:', data.id);
  return { success: true, data };
}
