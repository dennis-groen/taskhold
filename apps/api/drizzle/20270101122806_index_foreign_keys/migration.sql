CREATE INDEX "shopping_item_addedById_idx" ON "shopping_item" ("added_by_id");--> statement-breakpoint
CREATE INDEX "shopping_item_checkedById_idx" ON "shopping_item" ("checked_by_id");--> statement-breakpoint
CREATE INDEX "shopping_photo_addedById_idx" ON "shopping_photo" ("added_by_id");--> statement-breakpoint
CREATE INDEX "shopping_purchase_listId_idx" ON "shopping_purchase" ("list_id");--> statement-breakpoint
CREATE INDEX "shopping_trip_householdId_idx" ON "shopping_trip" ("household_id");--> statement-breakpoint
CREATE INDEX "shopping_trip_shopperId_idx" ON "shopping_trip" ("shopper_id");--> statement-breakpoint
CREATE INDEX "shopping_trip_stay_userId_idx" ON "shopping_trip_stay" ("user_id");--> statement-breakpoint
CREATE INDEX "chore_assigneeId_idx" ON "chore" ("assignee_id");--> statement-breakpoint
CREATE INDEX "chore_completion_completedById_idx" ON "chore_completion" ("completed_by_id");--> statement-breakpoint
CREATE INDEX "house_info_entry_updatedBy_idx" ON "house_info_entry" ("updated_by");--> statement-breakpoint
CREATE INDEX "planned_meal_cookId_idx" ON "planned_meal" ("cook_id");