export type WaLang = 'en' | 'hi' | 'bn' | 'or';

export type WaTemplateKey =
  | 'otp'
  | 'bill'
  | 'coin_update'
  | 'due_reminder'
  | 'owner_alert'
  | 'owner_daily_summary'
  | 'campaign'
  | 'optout_confirm';

// AI-drafted hi, bn, or templates: marked "needs native review" in docs/decisions.md
export const WA_TEMPLATES: Record<WaTemplateKey, Record<WaLang, string>> = {
  otp: {
    en: '{brand}: Your verification code is {code}. Valid for 5 minutes. Do not share this code with anyone.',
    hi: '{brand}: आपका सत्यापन कोड {code} है। यह 5 मिनट के लिए मान्य है। यह कोड किसी के साथ साझा न करें।',
    bn: '{brand}: আপনার যাচাইকরণ কোড {code}। এটি ৫ মিনিটের জন্য বৈধ। এই কোড কারো সাথে শেয়ার করবেন না।',
    or: '{brand}: ଆପଣଙ୍କର ଯାଞ୍ଚ କୋଡ୍ {code} ଅଟେ। ଏହା ୫ ମିନିଟ୍ ପାଇଁ ବୈଧ। ଏହି କୋଡ୍ କାହା ସହିତ ସେୟାର୍ କରନ୍ତୁ ନାହିଁ।',
  },
  bill: {
    en: '{shopName} - Bill {billNo}\nTotal: {total}\n{coinsLine}\nView bill: {billUrl}',
    hi: '{shopName} - बिल {billNo}\nकुल: {total}\n{coinsLine}\nबिल देखें: {billUrl}',
    bn: '{shopName} - বিল {billNo}\nমোট: {total}\n{coinsLine}\nবিল দেখুন: {billUrl}',
    or: '{shopName} - ବିଲ୍ {billNo}\nମୋଟ: {total}\n{coinsLine}\nବିଲ୍ ଦେଖନ୍ତୁ: {billUrl}',
  },
  coin_update: {
    en: '{shopName}: Your {coinName} changed by {delta}. Current balance: {balance}.',
    hi: '{shopName}: आपके {coinName} में {delta} का बदलाव हुआ। वर्तमान बैलेंस: {balance}।',
    bn: '{shopName}: আপনার {coinName} {delta} পরিবর্তিত হয়েছে। বর্তমান ব্যালেন্স: {balance}।',
    or: '{shopName}: ଆପଣଙ୍କର {coinName} {delta} ପରିବର୍ତ୍ତନ ହୋଇଛି। ବର୍ତ୍ତମାନ ବାଲାନ୍ସ: {balance}।',
  },
  due_reminder: {
    en: '{shopName}: Friendly reminder for your pending udhaar balance of {amount}. Thank you.',
    hi: '{shopName}: आपके बकाया उधार {amount} का विनम्र अनुस्मारक। धन्यवाद।',
    bn: '{shopName}: আপনার বকেয়া {amount} পরিশোধের বিনীত অনুরোধ। ধন্যবাদ।',
    or: '{shopName}: ଆପଣଙ୍କର ବକେୟା ଉଧାର {amount} ପାଇଁ ବିନମ୍ର ସ୍ମରଣପତ୍ର। ଧନ୍ୟବାଦ।',
  },
  owner_alert: {
    en: '[{shopName}] Alert: {summary}',
    hi: '[{shopName}] अलर्ट: {summary}',
    bn: '[{shopName}] সতর্কতা: {summary}',
    or: '[{shopName}] ସତର୍କତା: {summary}',
  },
  owner_daily_summary: {
    en: '{shopName} Daily Summary ({date}): {billsCount} bills, total sales {salesTotal}.',
    hi: '{shopName} दैनिक सारांश ({date}): {billsCount} बिल, कुल बिक्री {salesTotal}।',
    bn: '{shopName} দৈনিক সারসংক্ষেপ ({date}): {billsCount}টি বিল, মোট বিক্রি {salesTotal}।',
    or: '{shopName} ଦୈନିକ ସାରାଂଶ ({date}): {billsCount} ବିଲ୍, ମୋଟ ବିକ୍ରି {salesTotal}।',
  },
  campaign: {
    en: '{shopName}: {offer}\nReply STOP to opt out.',
    hi: '{shopName}: {offer}\nबंद करने के लिए STOP या बंद लिखें।',
    bn: '{shopName}: {offer}\nবন্ধ করতে STOP বা থামুন লিখুন।',
    or: '{shopName}: {offer}\nବନ୍ଦ କରିବାକୁ STOP କିମ୍ବା ବନ୍ଦ ଲେଖନ୍ତୁ।',
  },
  optout_confirm: {
    en: '{shopName}: You have been unsubscribed from WhatsApp updates.',
    hi: '{shopName}: आपको WhatsApp अपडेट से हटा दिया गया है।',
    bn: '{shopName}: আপনাকে WhatsApp আপডেট থেকে আনসাবস্ক্রাইব করা হয়েছে।',
    or: '{shopName}: ଆପଣଙ୍କୁ WhatsApp ଅପଡେଟ୍ ରୁ ହଟାଇ ଦିଆଯାଇଛି।',
  },
};

export function renderWaTemplate(
  key: WaTemplateKey,
  lang: WaLang,
  params: Record<string, string | number>,
): string {
  const byLang = WA_TEMPLATES[key];
  const template = byLang[lang] ?? byLang.en;
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (_match, name: string) => {
    const val = params[name];
    return val === undefined || val === null ? '' : String(val);
  });
}
