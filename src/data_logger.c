/*
 * data_logger.c
 * ─────────────────────────────────────────────────────────────────
 * Fitness session persistence — writes CSV records and provides
 * an in-app history viewer for the last N sessions.
 *
 * CSV columns:
 *   timestamp, user_name, bmi, bmr, stamina_score,
 *   recommended_calories, xr_mode
 */

#include <stdio.h>
#include <string.h>
#include <time.h>
#include <stdlib.h>
#include "../include/data_logger.h"
#include "../include/athletic_assistant.h"

#define CSV_HEADER "timestamp,user_name,bmi,bmr,stamina_score,recommended_calories,xr_mode\n"

/* ─────────────────────────────────────────────────────────────────
   Internal helpers
   ───────────────────────────────────────────────────────────────── */

static int log_file_is_new(void)
{
    FILE *fp = fopen(SESSION_LOG_PATH, "r");
    if (!fp) return 1;   /* doesn't exist → new */
    fclose(fp);
    return 0;
}

/* ─────────────────────────────────────────────────────────────────
   Public API
   ───────────────────────────────────────────────────────────────── */

void logger_init(void)
{
    if (log_file_is_new()) {
        FILE *fp = fopen(SESSION_LOG_PATH, "w");
        if (fp) { fprintf(fp, CSV_HEADER); fclose(fp); }
    }
    /* XR telemetry log — append mode, no header needed */
    FILE *xr = fopen(XR_TELEMETRY_PATH, "a");
    if (xr) fclose(xr);
}

void logger_timestamp(char *buf, int buf_size)
{
    time_t now = time(NULL);
    struct tm *t = localtime(&now);
    strftime(buf, (size_t)buf_size, "%Y-%m-%dT%H:%M:%S", t);
}

void logger_record_session(const SessionRecord *rec)
{
    FILE *fp = fopen(SESSION_LOG_PATH, "a");
    if (!fp) return;

    fprintf(fp, "%s,%s,%.2f,%.2f,%.2f,%.2f,%s\n",
            rec->timestamp,
            rec->user_name,
            rec->bmi,
            rec->bmr,
            rec->stamina_score,
            rec->recommended_calories,
            rec->xr_mode);

    fclose(fp);
}

void logger_print_history(void)
{
    FILE *fp = fopen(SESSION_LOG_PATH, "r");
    if (!fp) {
        printf("  " YELLOW "No session history found yet.\n" RESET);
        return;
    }

    /* Collect all lines */
    char lines[MAX_HISTORY_ROWS + 2][256];
    int count = 0;
    while (fgets(lines[count], 256, fp) && count < MAX_HISTORY_ROWS + 1)
        count++;
    fclose(fp);

    if (count <= 1) {
        printf("  " YELLOW "No sessions recorded yet — start using the app!\n" RESET);
        return;
    }

    printf("\n  ┌───────────────────────────────────────────────────────────────────┐\n");
    printf("  │               " BOLD UNDERLINE "SESSION HISTORY (last %d)" RESET "                        │\n", MAX_HISTORY_ROWS);
    printf("  ├──────────────────┬────────────┬───────┬────────┬───────┬──────────┤\n");
    printf("  │ %-16s │ %-10s │ %5s │ %6s │ %5s │ %-8s │\n",
           "Timestamp", "Name", "BMI", "BMR", "Stam.", "XR Mode");
    printf("  ├──────────────────┼────────────┼───────┼────────┼───────┼──────────┤\n");

    /* Skip header (lines[0]), print the rest newest-first */
    int start = (count > MAX_HISTORY_ROWS) ? count - MAX_HISTORY_ROWS : 1;
    for (int i = start; i < count; i++) {
        char ts[32], name[50], xr_mode[32];
        float bmi, bmr, stam, cal;
        if (sscanf(lines[i], "%31[^,],%49[^,],%f,%f,%f,%f,%31[^\n]",
                   ts, name, &bmi, &bmr, &stam, &cal, xr_mode) == 7) {
            /* shorten timestamp to HH:MM:SS date */
            char short_ts[20];
            strncpy(short_ts, ts, 19); short_ts[19] = '\0';
            printf("  │ %-16s │ %-10s │ " CYAN "%5.2f" RESET " │ " CYAN "%6.0f" RESET " │ " CYAN "%5.1f" RESET " │ %-8s │\n",
                   short_ts, name, bmi, bmr, stam, xr_mode);
        }
    }
    printf("  └──────────────────┴────────────┴───────┴────────┴───────┴──────────┘\n");
}

/* ─────────────────────────────────────────────────────────────────
   AI form-coach workouts (written by dashboard/ → /workout page)
   CSV: timestamp,user_name,exercise,reps,partial_reps,form_score,
        duration_s,calories,top_issue
   ───────────────────────────────────────────────────────────────── */

typedef struct {
    char  ts[32];
    char  name[50];
    char  exercise[16];
    int   reps;
    int   partial;
    float form;
    float duration;
    float kcal;
    char  issue[128];
} WorkoutRow;

static const char *exercise_label(const char *id)
{
    if (strcmp(id, "squat")  == 0) return "Squat";
    if (strcmp(id, "pushup") == 0) return "Push-up";
    if (strcmp(id, "curl")   == 0) return "Bicep Curl";
    return id;
}

void logger_print_workouts(void)
{
    FILE *fp = fopen(WORKOUT_LOG_PATH, "r");
    if (!fp) {
        printf("  " YELLOW "No AI workouts yet." RESET "\n\n");
        printf("  Start one from the web dashboard:\n");
        printf("    " CYAN "cd dashboard && npm run dev" RESET "   then open " CYAN "http://localhost:3000/workout" RESET "\n");
        printf("  Your webcam + a pose-estimation model will count reps and score your form.\n");
        return;
    }

    WorkoutRow rows[MAX_HISTORY_ROWS];
    int  count = 0, total = 0, total_reps = 0;
    float total_kcal = 0.0f;
    char line[512];

    fgets(line, sizeof(line), fp);                 /* skip header */
    while (fgets(line, sizeof(line), fp)) {
        WorkoutRow r;
        memset(&r, 0, sizeof(r));
        if (sscanf(line, "%31[^,],%49[^,],%15[^,],%d,%d,%f,%f,%f,%127[^\r\n]",
                   r.ts, r.name, r.exercise, &r.reps, &r.partial,
                   &r.form, &r.duration, &r.kcal, r.issue) < 8)
            continue;
        total++;
        total_reps += r.reps;
        total_kcal += r.kcal;
        /* keep the most recent MAX_HISTORY_ROWS in a ring buffer */
        rows[count % MAX_HISTORY_ROWS] = r;
        count++;
    }
    fclose(fp);

    if (total == 0) {
        printf("  " YELLOW "The AI workout log is empty." RESET "\n");
        return;
    }

    int shown = count < 10 ? count : 10;
    printf("\n  ┌──────────────────────────────────────────────────────────────────┐\n");
    printf("  │           " BOLD UNDERLINE "AI FORM COACH — COMPUTER-VISION WORKOUTS" RESET "               │\n");
    printf("  ├──────────────────┬────────────┬──────┬─────────┬───────┬─────────┤\n");
    printf("  │ %-16s │ %-10s │ %4s │ %7s │ %5s │ %7s │\n",
           "Timestamp", "Exercise", "Reps", "Partial", "Form", "kcal");
    printf("  ├──────────────────┼────────────┼──────┼─────────┼───────┼─────────┤\n");
    for (int i = count - shown; i < count; i++) {
        const WorkoutRow *r = &rows[i % MAX_HISTORY_ROWS];
        char short_ts[17];
        strncpy(short_ts, r->ts, 16); short_ts[16] = '\0';
        const char *col = r->form >= 80 ? GREEN : (r->form >= 60 ? YELLOW : RED);
        printf("  │ %-16s │ %-10s │ " CYAN "%4d" RESET " │ %7d │ %s%5.0f" RESET " │ %7.1f │\n",
               short_ts, exercise_label(r->exercise), r->reps, r->partial, col, r->form, r->kcal);
    }
    printf("  └──────────────────┴────────────┴──────┴─────────┴───────┴─────────┘\n");
    printf("  Total: " BOLD "%d" RESET " sets  •  " BOLD "%d" RESET " full reps  •  ~" BOLD "%.0f" RESET " kcal\n\n",
           total, total_reps, total_kcal);

    /* ── Coaching tip from the most recent set ──────────────────── */
    const WorkoutRow *last = &rows[(count - 1) % MAX_HISTORY_ROWS];
    printf("  " BOLD "Coach's tip for your next %s set:" RESET "\n  ", exercise_label(last->exercise));
    if (last->form < 70) {
        printf("Form score was %.0f/100. Main issue: " YELLOW "%s" RESET ".\n"
               "  Drop the reps by a third and slow down until the score is above 80.\n",
               last->form, last->issue);
    } else if (last->partial * 3 > last->reps) {
        printf("%d of %d reps were partial. Work on full range of motion before adding reps.\n",
               last->partial, last->reps + last->partial);
    } else {
        int target = last->reps + (last->reps < 10 ? 2 : 3);
        printf("Solid set (%.0f/100). Progress to " GREEN "%d reps" RESET " next time.\n",
               last->form, target);
    }
}

/* ─────────────────────────────────────────────────────────────────
   AI chat coach plan (written by dashboard/ → /coach page)
   ───────────────────────────────────────────────────────────────── */

void logger_print_coach_plan(void)
{
    FILE *fp = fopen(COACH_PLAN_PATH, "r");
    if (!fp) {
        printf("  " YELLOW "No coach plan yet." RESET "\n\n");
        printf("  Chat with the coach in the web dashboard and apply a change:\n");
        printf("    " CYAN "cd dashboard && npm run dev" RESET "   then open " CYAN "http://localhost:3000/coach" RESET "\n");
        return;
    }

    char line[512];
    printf("  " BOLD UNDERLINE "AI CHAT COACH: YOUR CURRENT PLAN" RESET "\n\n");
    while (fgets(line, sizeof(line), fp))
        printf("  %s", line);
    fclose(fp);
}
