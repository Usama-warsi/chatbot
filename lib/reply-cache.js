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
const BACK_REFERENCES = new Set(("it its that this these those they them their theirs he him his she her hers " +
    "wo woh ye yeh iska uska inka unka isme usme").split(" "));

function stem(word) {
    return word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word;
}

// The chatbot's own name says nothing about what is asked ("Usama experience" = "experience").
function questionWords(message, bot) {
    const words = normalize(message).split(" ").filter(Boolean);
    const name = new Set(normalize(bot.name || "").split(" "));
    return {
        key: [...new Set(words.filter(word => !FILLER.has(word) && !BACK_REFERENCES.has(word) && !name.has(word))
            .map(stem))].sort(),
        refersBack: words.some(word => BACK_REFERENCES.has(word))
    };
}

// Edit distance with swapped neighbours counting as one edit, so "experiecne" matches "experience".
function typos(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 3;
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
        for (let j = 1; j <= b.length; j++) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
        }
    }
    return d[a.length][b.length];
}

function sameWord(a, b) {
    if (a === b) return true;
    const short = Math.min(a.length, b.length);
    return short >= 5 && typos(a, b) <= (short >= 8 ? 2 : 1);
}

function similarity(a, b) {
    const shared = a.filter(word => b.some(other => sameWord(word, other))).length;
    return shared / (a.length + b.length - shared);
}

// Answers built from a live data API go stale sooner, so they are reused for one day only.
function since(days = MAX_AGE_DAYS) {
    return new Date(Date.now() - days * 864e5).toISOString();
}

// Returns a saved AI answer for a question asking the same thing, ignoring word order and filler words.
export async function findCachedReply(bot, message) {
    if (!bot.cache_replies || message.length > 200) return null;
    const { key } = questionWords(message, bot);
    if (!key.length || key.length > MAX_WORDS) return null;
    const { data, error } = await database().from("support_reply_cache").select("id,question,answer,hits")
        .eq("bot_id", bot.id).gte("created_at", since(bot.data_api_url ? 1 : MAX_AGE_DAYS)).order("created_at", { ascending: false }).limit(1000);
    if (error) throw error;
    let best = null, score = 0;
    for (const row of data) {
        // Re-read the saved question so older rows follow the current matching rules.
        const value = similarity(key, questionWords(row.question, bot).key);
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
    const { key, refersBack } = questionWords(message, bot);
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
