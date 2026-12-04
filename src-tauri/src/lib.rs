mod ai;
mod concepts;
pub mod ent;
mod library;
mod mdfile;
mod scheduler;
mod sync;
mod tutor;
use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct AppInfo {
    pub name: String,
    pub version: String,
}

/// Returns the application name and version from Cargo metadata.
#[tauri::command]
fn app_info() -> AppInfo {
    AppInfo {
        name: "Amber".to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| ai::init(app))
        .invoke_handler(tauri::generate_handler![
            app_info,
            library::get_vault,
            library::set_vault,
            library::import_files,
            library::import_url,
            library::import_text,
            library::list_documents,
            library::search,
            library::rebuild_index,
            library::list_skipped,
            library::read_note,
            library::textbooks::list_textbooks,
            library::textbooks::import_textbook,
            library::textbooks::cancel_textbook_import,
            library::semantic::hybrid_search,
            library::semantic::embedding_status,
            library::semantic::download_embedding_model,
            library::semantic::index_embeddings,
            library::semantic::cancel_embeddings,
            ai::list_providers,
            ai::set_api_key,
            ai::delete_api_key,
            ai::set_base_url,
            ai::test_provider,
            ai::list_models,
            ai::set_default_model,
            ai::get_default_model,
            ai::chat_stream,
            ai::cancel_chat,
            concepts::store::list_concepts,
            concepts::store::concept_marks,
            concepts::store::delete_concept,
            concepts::store::save_concepts,
            concepts::check::check_explanation,
            concepts::extract::plan_extraction,
            concepts::extract::extract_concepts,
            concepts::extract::cancel_extraction,
            concepts::extract::load_concept_draft,
            concepts::extract::discard_concept_draft,
            scheduler::get_card_state,
            scheduler::concept_memory,
            scheduler::record_review,
            scheduler::preview_review,
            tutor::notebook::list_notebooks,
            tutor::notebook::create_notebook,
            tutor::notebook::update_notebook,
            tutor::notebook::delete_notebook,
            tutor::chats::list_chats,
            tutor::chats::list_recent_chats,
            tutor::chats::load_chat,
            tutor::chats::delete_chat,
            tutor::send::tutor_send,
            tutor::studio::store::list_studio,
            tutor::studio::store::load_studio_item,
            tutor::studio::store::delete_studio_item,
            tutor::studio::store::update_studio_progress,
            tutor::studio::generate::studio_generate,
            tutor::studio::keep::keep_flashcards,
            tutor::studio::keep::check_quiz_answer,
            ent::commands::ent_estimate,
            ent::commands::ent_generate,
            ent::commands::ent_cancel,
            ent::commands::ent_list_bank,
            ent::commands::ent_subject_info,
            ent::session_commands::ent_preview_test,
            ent::session_commands::ent_start_test,
            ent::session_commands::ent_session,
            ent::session_commands::ent_answer,
            ent::session_commands::ent_flag,
            ent::session_commands::ent_record_time,
            ent::session_commands::ent_pause,
            ent::session_commands::ent_resume,
            ent::session_commands::ent_submit,
            ent::session_commands::ent_discard,
            ent::session_commands::ent_list_attempts,
            ent::session_commands::ent_get_attempt,
            ent::session_commands::ent_add_to_review
        ])
        .run(tauri::generate_context!())
        .expect("error while running Amber");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn app_info_reports_name_and_version() {
        let info = app_info();
        assert_eq!(info.name, "Amber");
        assert_eq!(info.version, env!("CARGO_PKG_VERSION"));
    }

    #[test]
    fn app_info_serializes_to_expected_shape() {
        let json = serde_json::to_value(app_info()).unwrap();
        assert_eq!(json["name"], "Amber");
        assert!(json["version"].is_string());
    }
}
