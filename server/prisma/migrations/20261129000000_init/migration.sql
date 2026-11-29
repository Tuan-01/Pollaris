-- CreateEnum
CREATE TYPE "Role" AS ENUM ('USER', 'ADMIN');

-- CreateEnum
CREATE TYPE "PollCategory" AS ENUM ('TECHNOLOGY', 'TRAVEL', 'FOOD', 'ENTERTAINMENT', 'SPORTS', 'LIFESTYLE', 'COMMUNITY', 'GENERAL');

-- CreateEnum
CREATE TYPE "PollVisibility" AS ENUM ('PUBLIC', 'UNLISTED');

-- CreateEnum
CREATE TYPE "ResultPolicy" AS ENUM ('ALWAYS', 'AFTER_VOTE', 'AFTER_CLOSE');

-- CreateEnum
CREATE TYPE "PollStatus" AS ENUM ('ACTIVE', 'CLOSED');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "username" VARCHAR(50) NOT NULL,
    "email" VARCHAR(100) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'USER',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "polls" (
    "id" UUID NOT NULL,
    "creator_id" UUID NOT NULL,
    "title" VARCHAR(250) NOT NULL,
    "description" TEXT,
    "category" "PollCategory" NOT NULL DEFAULT 'GENERAL',
    "visibility" "PollVisibility" NOT NULL DEFAULT 'PUBLIC',
    "result_policy" "ResultPolicy" NOT NULL DEFAULT 'ALWAYS',
    "status" "PollStatus" NOT NULL DEFAULT 'ACTIVE',
    "deadline" TIMESTAMPTZ(6) NOT NULL,
    "final_option_id" UUID,
    "final_reason" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "polls_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "poll_options" (
    "id" UUID NOT NULL,
    "poll_id" UUID NOT NULL,
    "text" VARCHAR(200) NOT NULL,
    "option_order" INTEGER NOT NULL,
    "vote_count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "poll_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "votes" (
    "id" UUID NOT NULL,
    "poll_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "option_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "votes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "polls_status_visibility_created_at_idx" ON "polls"("status", "visibility", "created_at");

-- CreateIndex
CREATE INDEX "polls_category_idx" ON "polls"("category");

-- CreateIndex
CREATE INDEX "polls_creator_id_idx" ON "polls"("creator_id");

-- CreateIndex
CREATE UNIQUE INDEX "poll_options_poll_id_option_order_key" ON "poll_options"("poll_id", "option_order");

-- CreateIndex
CREATE UNIQUE INDEX "poll_options_id_poll_id_key" ON "poll_options"("id", "poll_id");

-- CreateIndex
CREATE INDEX "votes_option_id_idx" ON "votes"("option_id");

-- CreateIndex
CREATE UNIQUE INDEX "votes_poll_id_user_id_key" ON "votes"("poll_id", "user_id");

-- AddForeignKey
ALTER TABLE "polls" ADD CONSTRAINT "polls_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "polls" ADD CONSTRAINT "polls_final_option_id_fkey" FOREIGN KEY ("final_option_id") REFERENCES "poll_options"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "poll_options" ADD CONSTRAINT "poll_options_poll_id_fkey" FOREIGN KEY ("poll_id") REFERENCES "polls"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "votes" ADD CONSTRAINT "votes_poll_id_fkey" FOREIGN KEY ("poll_id") REFERENCES "polls"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "votes" ADD CONSTRAINT "votes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "votes" ADD CONSTRAINT "votes_option_id_poll_id_fkey" FOREIGN KEY ("option_id", "poll_id") REFERENCES "poll_options"("id", "poll_id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Hand-written integrity rules (not expressible in schema.prisma)
-- ---------------------------------------------------------------------------

-- Tallies can never go negative (vote replacement / moderation must keep them consistent).
ALTER TABLE "poll_options" ADD CONSTRAINT "poll_options_vote_count_nonnegative" CHECK ("vote_count" >= 0);

-- Option display order starts at 1.
ALTER TABLE "poll_options" ADD CONSTRAINT "poll_options_order_positive" CHECK ("option_order" >= 1);

-- A poll question must be meaningful (mirrors the API rule: 10..250 chars).
ALTER TABLE "polls" ADD CONSTRAINT "polls_title_length" CHECK (char_length(btrim("title")) >= 10);

-- Option text cannot be blank.
ALTER TABLE "poll_options" ADD CONSTRAINT "poll_options_text_not_blank" CHECK (char_length(btrim("text")) >= 1);

-- A recorded decision always comes with its option (UC11).
ALTER TABLE "polls" ADD CONSTRAINT "polls_final_reason_requires_option" CHECK ("final_reason" IS NULL OR "final_option_id" IS NOT NULL);
