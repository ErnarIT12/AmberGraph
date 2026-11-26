//! The human-readable half of a studio file: what a reader sees in Obsidian. Labels are
//! avoided on purpose, since the file is written in the language of the sources.

use super::data::{Cards, Data, MindNode, Mindmap, Plan, Question, QuestionKind, Quiz};
use crate::tutor::chats::Source;

const QUOTE: usize = 120;

fn line(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn cites(numbers: &[u32]) -> String {
    numbers
        .iter()
        .map(|n| format!("[{n}]"))
        .collect::<Vec<_>>()
        .join("")
}

fn question(n: usize, q: &Question, out: &mut String) {
    out.push_str(&format!("\n## {n}. {}\n\n", line(&q.prompt)));
    if q.kind == QuestionKind::Mcq {
        for (i, option) in q.options.iter().flatten().enumerate() {
            let letter = char::from(b'A' + u8::try_from(i).unwrap_or(0));
            let text = format!("{letter}. {}", line(option));
            if q.answer_index.is_some_and(|a| usize::from(a) == i) {
                out.push_str(&format!("- **{text}**\n"));
            } else {
                out.push_str(&format!("- {text}\n"));
            }
        }
        out.push('\n');
    } else if let Some(answer) = &q.answer {
        out.push_str(&format!("> **{}**\n>\n", line(answer)));
    }
    out.push_str(&format!("> {} {}\n", line(&q.explanation), cites(&q.cites)));
}

fn quiz(quiz: &Quiz, out: &mut String) {
    for (i, q) in quiz.questions.iter().enumerate() {
        question(i + 1, q, out);
    }
}

fn cards(cards: &Cards, out: &mut String) {
    for card in &cards.cards {
        out.push_str(&format!(
            "\n**{}**\n\n{} {}\n\n---\n",
            line(&card.front),
            line(&card.back),
            cites(&card.cites)
        ));
    }
}

fn branch(node: &MindNode, depth: usize, out: &mut String) {
    out.push_str(&format!("{}- {}\n", "  ".repeat(depth), line(&node.title)));
    for child in &node.children {
        branch(child, depth + 1, out);
    }
}

fn plan(plan: &Plan, out: &mut String) {
    for day in &plan.days {
        out.push_str(&format!("\n## {} {}\n\n", day.date, line(&day.focus)));
        for task in &day.tasks {
            out.push_str(&format!("- [ ] {}\n", line(task)));
        }
    }
}

/// The passages the item may cite, one per line.
fn sources(sources: &[Source], out: &mut String) {
    if sources.is_empty() {
        return;
    }
    out.push_str("\n---\n\n");
    for s in sources {
        let quote: String = line(&s.quote).chars().take(QUOTE).collect();
        out.push_str(&format!("- [{}] {}: {quote}\n", s.n, line(&s.title)));
    }
}

/// The Markdown body above the data block: title, the item, then its sources.
pub fn markdown(title: &str, data: &Data, passages: &[Source]) -> String {
    let mut out = format!("# {}\n", line(title));
    match data {
        Data::Quiz(d) => quiz(d, &mut out),
        Data::Cards(d) => cards(d, &mut out),
        Data::Mindmap(Mindmap { root }) => {
            out.push('\n');
            branch(root, 0, &mut out);
        }
        Data::Plan(d) => plan(d, &mut out),
        Data::Theory(d) => {
            out.push('\n');
            out.push_str(d.markdown.trim());
            out.push('\n');
        }
    }
    sources(passages, &mut out);
    // The app reads the last fence of this name; text above must not open one.
    out.replace("```amber-json", "``` amber-json")
}
