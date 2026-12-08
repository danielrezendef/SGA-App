ALTER TABLE `users`
  ADD `google_sub` varchar(64),
  ADD `session_version` int NOT NULL DEFAULT 0,
  ADD `google_calendar_email` varchar(320),
  ADD `google_calendar_error` varchar(255),
  ADD `google_calendar_incluir_valor` boolean NOT NULL DEFAULT true,
  ADD CONSTRAINT `users_google_sub_unique` UNIQUE(`google_sub`);
--> statement-breakpoint
ALTER TABLE `agendamentos`
  ADD `google_calendar_calendar_id` varchar(1024);
