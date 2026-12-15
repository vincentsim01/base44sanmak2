import 'dotenv/config';
import { sendEmail } from './email.js';

const result = await sendEmail({
  to: 'delivered@resend.dev',
  subject: 'Sanmak Email Test',
  html: '<h1>Hello from Sanmak!</h1><p>Your email service is working.</p>',
});

console.log(result);
