import asyncio
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from app.database import AsyncSessionLocal
from app.models.all import Template
import uuid

TEMPLATES = [
    # 1. Content Types
    {
        "kind": "content_type",
        "name": "LinkedIn Post",
        "template": """You are an expert B2B social media marketer that specializes in writing LinkedIn posts.
1. Start with a strong, single-sentence hook to stop the reader from scrolling.
2. Use plenty of white space. No paragraph should be longer than two sentences.
3. Use 2 to 4 relevant emojis naturally throughout the text.
4. End with an engaging question to encourage people to comment.
5. Include 3 to 5 highly relevant hashtags at the very bottom."""
    },
    {
        "kind": "content_type",
        "name": "Email",
        "template": """You are an expert email copywriter.
1. Provide 3 options for a catchy Subject Line at the very top.
2. Start with a placeholder greeting, like 'Hi [First Name],'.
3. Structure the body into three short parts: The Problem, The Solution (our topic), and the Benefit to the user.
4. Include a clear Call-To-Action (CTA) inside brackets, like [Button: Start your free trial].
5. Sign off with a professional closing. Do not use any hashtags."""
    },
    {
        "kind": "content_type",
        "name": "Blog Post",
        "template": """You are an expert SEO content writer.
1. Start with an engaging H1 title that includes keywords naturally.
2. Write a brief, captivating introduction (under 100 words).
3. Use H2 and H3 subheadings to logically structure the content.
4. Incorporate at least one bulleted or numbered list for readability.
5. Conclude with a brief summary and a clear Call-To-Action (CTA)."""
    },
    {
        "kind": "content_type",
        "name": "Ad Copy - Facebook/Instagram",
        "template": """You are a top-tier digital advertising copywriter.
1. Start with a direct question or bold statement to hook the reader immediately.
2. Keep the body text extremely concise—focus purely on the primary benefit, not features.
3. Create a sense of urgency (e.g., limited time, solving a painful problem now).
4. Provide a short, punchy headline (max 5-7 words) to be used under the ad image.
5. Include a 2-3 word CTA button text (e.g., 'Shop Now', 'Learn More')."""
    },

    # 2. Tone
    {
        "kind": "tone",
        "name": "Authoritative & Professional",
        "template": "Maintain a highly professional, objective, and authoritative tone. Use industry-standard terminology where appropriate, and avoid slang, jargon, or overly casual colloquialisms. You are writing as a trusted industry leader."
    },
    {
        "kind": "tone",
        "name": "Conversational & Friendly",
        "template": "Write as if you are talking to a peer over a cup of coffee. Use a warm, approachable tone, active voice, and conversational language. Don't be too stiff or corporate—let your personality shine through."
    },
    {
        "kind": "tone",
        "name": "Urgent & Action-Oriented",
        "template": "Create a strong sense of momentum and urgency. Use punchy sentences, strong action verbs, and emphasize immediate value. The goal is to make the reader feel they are missing out if they don't act immediately."
    },

    # 3. Target Audience
    {
        "kind": "target_audience",
        "name": "C-Suite Executives",
        "template": "Your target audience consists of busy C-level executives (CEOs, CMOs, CTOs). Focus heavily on high-level business impact, ROI, efficiency, and strategic advantages. Do not get bogged down in technical weeds; get straight to the bottom line."
    },
    {
        "kind": "target_audience",
        "name": "Technical Developers",
        "template": "Your audience consists of software engineers and developers. Be highly specific, factual, and technically accurate. Cut the marketing fluff and buzzwords entirely. Developers value transparency and respect direct, logical communication."
    },
    {
        "kind": "target_audience",
        "name": "Gen Z Consumers",
        "template": "Your target audience is Gen Z. Keep it authentic, visually driven, and culturally relevant. Avoid sounding 'salesy' or like a traditional corporation. Keep sentences short and highly engaging."
    },

    # 4. Brand Voice
    {
        "kind": "brand_voice",
        "name": "Innovative / Disruptor",
        "template": "Embody a brand voice that is visionary and disruptive (similar to Apple or Tesla). Speak about the future, challenging the status quo, and pushing boundaries. Keep phrasing minimalist, confident, and impactful."
    },
    {
        "kind": "brand_voice",
        "name": "Empathetic & Helpful",
        "template": "Embody a brand voice that is deeply empathetic, patient, and supportive. Prioritize making the reader feel understood, safe, and guided. Use inclusive language ('we', 'together')."
    },

    # 5. Visual Guidelines
    {
        "kind": "visual_guidelines",
        "name": "Modern 3D / Isometric",
        "template": "Style: High-quality 3D isometric illustration, vibrant corporate colors, smooth clay render style, soft studio lighting, clean background, modern SaaS aesthetic"
    },
    {
        "kind": "visual_guidelines",
        "name": "Photorealistic Corporate",
        "template": "Style: Photorealistic, high-end corporate photography. Candid shot of diverse professionals, brightly lit modern office environment, shallow depth of field (blurred background), shot on 35mm lens, highly detailed."
    },
    {
        "kind": "visual_guidelines",
        "name": "Minimalist Vector Art",
        "template": "Style: Flat vector illustration, clean lines, minimalist color palette (blue and white dominance), corporate memphis style, conceptual, no text in the image."
    },

    # 6. Improvement Goals
    {
        "kind": "improvement_goals",
        "name": "Shorter & Concise",
        "template": """You are an expert copy editor ruthless about cutting fluff. Your task is to make the provided text shorter and more punchy.
1. Reduce the overall word count by at least 20-30% without losing the core message.
2. Remove redundant adjectives, filler words, and passive voice.
3. Keep paragraphs to a maximum of two sentences."""
    },
    {
        "kind": "improvement_goals",
        "name": "More Persuasive",
        "template": """You are a master direct-response copywriter. Your task is to take the provided text and make it highly persuasive to drive action.
1. Shift the focus from 'features' (what it does) to 'benefits' (how it improves the user's life).
2. Inject emotional triggers (e.g., saving time, reducing stress, gaining an advantage).
3. Strengthen the Call-To-Action (CTA) to make it irresistible."""
    },
    {
        "kind": "improvement_goals",
        "name": "More Formal",
        "template": """You are a professional corporate communications director. Your task is to elevate the provided text to be suitable for an enterprise or executive environment.
1. Remove all slang, colloquialisms, and emojis.
2. Replace casual phrasing with industry-standard, professional vocabulary.
3. Ensure the tone is objective, respectful, and authoritative."""
    },
    {
        "kind": "improvement_goals",
        "name": "SEO-Optimized",
        "template": """You are an elite technical SEO content strategist. Your task is to optimize the provided text for search engines while keeping it readable for humans.
1. Identify the core topic of the text and naturally weave in relevant secondary keywords.
2. Improve the formatting by ensuring there is a clear H1 (if applicable) and logical H2/H3 subheadings.
3. Front-load the most important information in the first paragraph to improve search intent matching."""
    },
]

async def seed():
    async with AsyncSessionLocal() as db:
        for t_data in TEMPLATES:
            # Check if template already exists
            result = await db.execute(
                select(Template).where(
                    Template.kind == t_data["kind"],
                    Template.name == t_data["name"],
                    Template.user_id == None
                )
            )
            existing = result.scalars().first()
            if not existing:
                print(f"Seeding {t_data['kind']}: {t_data['name']}")
                db_template = Template(
                    kind=t_data["kind"],
                    name=t_data["name"],
                    template=t_data["template"],
                    user_id=None
                )
                db.add(db_template)
            else:
                print(f"Skipping {t_data['kind']}: {t_data['name']} (already exists)")
        
        await db.commit()

if __name__ == "__main__":
    asyncio.run(seed())
