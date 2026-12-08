import nodemailer from "nodemailer";

const user=process.env.REGISTRATION_SMTP_USER?.trim();
const pass=process.env.REGISTRATION_SMTP_PASSWORD?.trim();
const host=process.env.REGISTRATION_SMTP_HOST?.trim() || "smtp.gmail.com";
const port=Number(process.env.REGISTRATION_SMTP_PORT || 465);
const from=process.env.REGISTRATION_SMTP_FROM?.trim() || user;

export const registrationAvailable=Boolean(user && pass && from && [465,587].includes(port));
const transport=registrationAvailable && nodemailer.createTransport({
  host,port,secure:port===465,requireTLS:port===587,
  auth:{user,pass:host==="smtp.gmail.com"?pass.replace(/\s/g,""):pass},
  connectionTimeout:8000,greetingTimeout:8000,socketTimeout:12000,
  disableFileAccess:true,disableUrlAccess:true
});

export async function sendRegistrationCode(email,code){
  if(!transport)throw Error("Почта для регистрации ещё не настроена.");
  const result=await transport.sendMail({
    from:{name:"Мой отклик",address:from},to:{address:email,name:""},
    subject:"Код подтверждения для «Мой отклик»",
    text:`Код подтверждения: ${code}\n\nКод действует 10 минут. Если вы не запрашивали регистрацию, просто проигнорируйте это письмо.`
  });
  if(!result.accepted.length)throw Error("Почтовый сервер не принял письмо.");
}

