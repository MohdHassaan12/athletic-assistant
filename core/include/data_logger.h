/*
 * data_logger.h
 * ─────────────────────────────────────────────────────────────────
 * Session persistence layer — logs user fitness sessions to CSV for
 * future XR data pipeline consumption (analytics, ML, trend tracking).
 *
 * Log file: logs/fitness_sessions.log
 * Format  : CSV (timestamp, name, bmi, bmr, stamina, calories, mode)
 */

#ifndef DATA_LOGGER_H
#define DATA_LOGGER_H

#define SESSION_LOG_PATH  "logs/fitness_sessions.log"
#define XR_TELEMETRY_PATH "logs/xr_telemetry.log"
#define WORKOUT_LOG_PATH  "logs/workout_sessions.log"  /* written by the AI form coach */
#define COACH_PLAN_PATH   "logs/coach_plan.txt"        /* written by the AI chat coach */
#define MAX_HISTORY_ROWS  20   /* rows shown in the history viewer */

/* ── Session record written to log ───────────────────────────────── */
typedef struct {
    char  timestamp[32];       /* ISO-8601 datetime string           */
    char  user_name[50];
    float bmi;
    float bmr;
    float stamina_score;       /* 0 if test not taken this session   */
    float recommended_calories;
    char  xr_mode[32];         /* XR display mode label              */
} SessionRecord;

/* ── API ─────────────────────────────────────────────────────────── */

/** Ensure log directory and file exist; write CSV header if new. */
void logger_init(void);

/** Append a session record to the CSV log. */
void logger_record_session(const SessionRecord *rec);

/** Pretty-print the last MAX_HISTORY_ROWS sessions to stdout. */
void logger_print_history(void);

/**
 * Print AI form-coach workouts (computer-vision rep counting) recorded by
 * the web dashboard in WORKOUT_LOG_PATH, plus a coaching tip for the
 * next set based on the most recent one.
 */
void logger_print_workouts(void);

/** Print the plan last applied in the web dashboard's AI chat coach. */
void logger_print_coach_plan(void);

/** Fill timestamp field with current local time (ISO-8601). */
void logger_timestamp(char *buf, int buf_size);

#endif /* DATA_LOGGER_H */
