/**
 * 👑 TEMU VIP EMPIRE — DUAL-ENGINE AI SUITE (Zero-Defect Edition)
 * 
 * Primary: Alibaba Cloud Qwen-Plus (Specialized in 1688 Chinese-to-English specs)
 * Fallback: Google Gemini 2.5 Flash (Ultra-fast, high-converting copywriting)
 * 
 * Auto-cleans Markdown ticks (```json) for 100% reliable JSON parsing.
 */

// تنظيف مخرجات الـ AI من أي وسوم Markdown قبل الإرجاع
function cleanAIOutput(rawText: string): string {
  if (!rawText) return '';
  return rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/g, '')
    .trim();
}

export async function generateSEOContent(prompt: string): Promise<string | null> {
  const alibabaKey = process.env.ALIBABA_API_KEY;
  const geminiKey = process.env.GEMINI_API_KEY;

  if (!alibabaKey && !geminiKey) {
    console.error('[AI Engine] ❌ Missing both ALIBABA_API_KEY and GEMINI_API_KEY in .env!');
    return null;
  }

  // ==========================================
  // 🚀 المحرك الأول (الأساسي): ALIBABA CLOUD (Qwen-Plus)
  // ==========================================
  if (alibabaKey) {
    try {
      console.log('[AI Engine] 🤖 Triggering Primary: Alibaba Cloud (Qwen-Plus)...');
      
      const alibabaRes = await fetch('https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${alibabaKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: "qwen-plus",
          temperature: 0.3, // درجة حرارة منخفضة لضمان دقة مواصفات السلعة
          messages: [
            { 
              role: "system", 
              content: "You are an elite cross-border e-commerce copywriter for Temu. You MUST strictly output RAW JSON ONLY without any markdown formatting, code blocks, or preamble." 
            },
            { role: "user", content: prompt }
          ]
        })
      });

      if (alibabaRes.ok) {
        const data = await alibabaRes.json();
        const rawContent = data.choices?.[0]?.message?.content?.trim();
        if (rawContent) {
          const cleanedText = cleanAIOutput(rawContent);
          console.log('[AI Engine] ✅ Alibaba Qwen Success!');
          return cleanedText;
        }
      } else {
        const errText = await alibabaRes.text().catch(() => '');
        console.warn(`[AI Engine] ⚠️ Alibaba returned HTTP ${alibabaRes.status}. Switching to Fallback...`, errText.substring(0, 80));
      }
    } catch (error) {
      console.error('[AI Engine] ⚠️ Alibaba fetch error:', (error as Error).message);
    }
  }

  // ==========================================
  // 🛡️ المحرك الثاني (الاحتياطي للطوارئ): GOOGLE GEMINI
  // ==========================================
  if (geminiKey) {
    try {
      console.log('[AI Engine] 🔄 Triggering Fallback: Google Gemini (2.5 Flash)...');
      
      // اعتماد الجيل الأحدث والأسرع من Gemini
      const modelName = 'gemini-2.5-flash';
      const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${geminiKey}`;
      
      const geminiRes = await fetch(geminiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.4,
            responseMimeType: "application/json" // 🛡️ إجبار Gemini على إخراج JSON صالح أصلياً
          }
        })
      });

      if (geminiRes.ok) {
        const data = await geminiRes.json();
        const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (rawText) {
          const cleanedText = cleanAIOutput(rawText);
          console.log('[AI Engine] ✅ Gemini 2.5 Flash Success!');
          return cleanedText;
        }
      } else {
        const errText = await geminiRes.text().catch(() => '');
        console.error(`[AI Engine] ❌ Gemini returned HTTP ${geminiRes.status}:`, errText.substring(0, 100));
      }
    } catch (error) {
      console.error('[AI Engine] ❌ Gemini fetch error:', (error as Error).message);
    }
  }

  // 💀 فشل كِلا المحركين
  console.error('[AI Engine] 💀 CRITICAL: Both AI Engines failed to respond!');
  return null;
}