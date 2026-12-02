import { normalize } from "./bots";
import { database, fail, uuid } from "./server";

const MAX_AGE_DAYS = 30;
const MAX_WORDS = 8;
// Words that do not change what a question asks for, in English and Roman Urdu.
const FILLER = new Set(("a an the is are am was be do does did you your yours u ur i me my we our us please pls plz " +
    "what which who how can could would will tell show give share know about of for to in on at and or with from " +
    "any some all have has provide offer offers get want need hi hello hey thanks thank kindly " +
    "list detail details info information available " +
    "kya kia hai hain ha he ka ki ke ko se me mein mai main ap aap apka apki apke apne mujhe hum hamein " +
    "batao bataen bataye bata btao do dein de karo kren krdo plz zara").split(" "));
// Words that point back to earlier messages; such follow-ups depend on the conversation.
const BACK_REFERENCES = new Set("it its that this these those they them wo woh ye yeh iska uska inka unka isme usme".split(" "));

function stem(word) {
    return word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word;
}

function questionWords(message) {
    const words = normalize(message).split(" ").filter(Boolean);
    return {
        key: [...new Set(words.filter(word => !FILLER.has(word) && !BACK_REFERENCES.has(word)).map(stem))].sort(),
        refersBack: words.some(word => BACK_REFERENCES.has(word))
    };
}

function similarity(a, b) {
    const shared = a.filter(word => b.includes(word)).length;
    return shared / (a.length + b.length - shared);
}

function since() {
    return new Date(Date.now() - MAX_AGE_DAYS * 864e5).toISOString();
}

// Returns a saved AI answer for a question asking the same thing, ignoring word order and filler words.
export async function findCachedReply(bot, message) {
    if (!bot.cache_replies || message.length > 200) return null;
    const { key } = questionWords(message);
    if (!key.length || key.length > MAX_WORDS) return null;
    const { data, error } = await database().from("support_reply_cache").select("id,question_key,answer,hits")
        .eq("bot_id", bot.id).gte("created_at", since()).order("created_at", { ascending: false }).limit(1000);
    if (error) throw error;
    let best = null, score = 0;
    for (const row of data) {
        const value = similarity(key, row.question_key.split(" "));
        if (value > score) [best, score] = [row, value];
    }
    return score >= 0.75 ? best : null;
}

export async function countCachedReply(row) {
    await database().from("support_reply_cache").update({ hits: row.hits + 1 }).eq("id", row.id);
}

// Saves standalone questions only: the first question in a chat, or one that does not refer to earlier messages.
export async function saveCachedReply(bot, message, answer, history) {
    if (!bot.cache_replies || message.length > 200) return;
    const { key, refersBack } = questionWords(message);
    const first = !history.some(item => item.role === "visitor");
    if (!key.length || key.length > MAX_WORDS || (!first && (refersBack || key.length < 2))) return;
    const { error } = await database().from("support_reply_cache").upsert({
        bot_id: bot.id, question_key: key.join(" "), question: message.slice(0, 200), answer,
        hits: 0, created_at: new Date().toISOString()
    }, { onConflict: "bot_id,question_key" });
    if (error) throw error;
}

export async function listCachedReplies(botId) {
    const { data, error } = await database().from("support_reply_cache").select("id,question,answer,hits,created_at")
        .eq("bot_id", botId).gte("created_at", since()).order("hits", { ascending: false })
        .order("created_at", { ascending: false }).limit(200);
    if (error) throw error;
    return data;
}

export async function deleteCachedReplies(botId, id) {
    if (id !== "all" && !uuid.test(id || "")) fail(400, "Choose a saved answer.");
    const query = database().from("support_reply_cache").delete().eq("bot_id", botId);
    const { error } = await (id === "all" ? query : query.eq("id", id));
    if (error) throw error;
}
