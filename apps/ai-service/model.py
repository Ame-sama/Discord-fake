import time
import re
from typing import Dict, Any
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split
from sklearn.metrics import accuracy_score, f1_score, precision_score, recall_score

# Tập dữ liệu huấn luyện song ngữ (Tiếng Việt + Tiếng Anh) cho Watch Party Chat
SENTIMENT_DATA = [
    # Positive (0 -> positive)
    ("hay quá trời ơi", "positive"),
    ("phim đỉnh thật sự", "positive"),
    ("quá tuyệt vời luôn", "positive"),
    ("cười xỉu haha hay quá", "positive"),
    ("đoạn này cảm động ghê", "positive"),
    ("nhạc nền cháy quá", "positive"),
    ("diễn xuất đỉnh cao", "positive"),
    ("tuyệt cú mèo", "positive"),
    ("xuất sắc 10 điểm", "positive"),
    ("thích cảnh này cực kỳ", "positive"),
    ("mãn nhãn thật sự", "positive"),
    ("vui quá mọi người ơi", "positive"),
    ("cảm ơn host đã mở phòng", "positive"),
    ("chất lượng video nét căng", "positive"),
    ("hóng tập tiếp theo quá", "positive"),
    ("siêu phẩm là đây chứ đâu", "positive"),
    ("đáng xem lắm luôn", "positive"),
    ("amazing good job", "positive"),
    ("this scene is awesome love it", "positive"),
    ("so funny lmao best part", "positive"),
    ("great video quality thanks", "positive"),
    ("beautiful soundtrack wow", "positive"),
    ("10/10 masterpiece", "positive"),
    ("yêu cả nhà nhiều", "positive"),
    ("quá đã luôn anh em", "positive"),

    # Neutral (neutral)
    ("đây là phút thứ mấy rồi", "neutral"),
    ("cho hỏi tên bài hát này là gì", "neutral"),
    ("ai đang xem cùng vậy", "neutral"),
    ("mọi người nghe rõ không", "neutral"),
    ("tập này dài bao nhiêu phút", "neutral"),
    ("để tôi lấy ly nước đã", "neutral"),
    ("phim này ra năm nào thế", "neutral"),
    ("tua lại đoạn trước xíu được không", "neutral"),
    ("chào mọi người mình mới vào", "neutral"),
    ("hôm nay xem gì tiếp theo", "neutral"),
    ("đồng bộ ổn chưa các bạn", "neutral"),
    ("có phụ đề tiếng việt không", "neutral"),
    ("nhân vật này là ai vậy", "neutral"),
    ("what time is it in the movie", "neutral"),
    ("hello everyone just joined", "neutral"),
    ("who is the main actor here", "neutral"),
    ("can we pause for a second", "neutral"),
    ("link video là gì vậy", "neutral"),
    ("bắt đầu chưa mọi người", "neutral"),
    ("tối nay mấy giờ nghỉ", "neutral"),

    # Negative (negative)
    ("chán quá đi mất", "negative"),
    ("phim dở tệ luôn", "negative"),
    ("cảnh này nhạt nhẽo ghê", "negative"),
    ("lag quá không xem nổi", "negative"),
    ("mất hứng thật sự", "negative"),
    ("kết thúc thất vọng quá", "negative"),
    ("âm thanh bị rè khó chịu", "negative"),
    ("buồn ngủ quá trời", "negative"),
    ("phí thời gian xem cái này", "negative"),
    ("tệ hại không hiểu gì", "negative"),
    ("xấu quá không đẹp", "negative"),
    ("bực mình thật sự", "negative"),
    ("boring scene skip please", "negative"),
    ("this is terrible and slow", "negative"),
    ("worst ending ever disappointed", "negative"),
    ("video is lagging so bad", "negative"),
    ("hate this character so much", "negative"),
    ("nhảm nhí quá", "negative"),
    ("chả ra làm sao cả", "negative"),
    ("khó chịu vô cùng", "negative"),
]

TOXIC_DATA = [
    # Toxic (1)
    ("ngu thế không biết", 1),
    ("đồ ngu vãi", 1),
    ("cút đi cho khuất mắt", 1),
    ("óc chó thật sự", 1),
    ("nói chuyện vô học thế", 1),
    ("im mồm đi thằng kia", 1),
    ("mày bị điên à", 1),
    ("chết đi cho rồi", 1),
    ("rác rưởi vãi", 1),
    ("đồ khốn nạn", 1),
    ("bọn ngu học", 1),
    ("súc vật thật", 1),
    ("shut up idiot", 1),
    ("you are so stupid", 1),
    ("go to hell trash", 1),
    ("wtf dumbass", 1),
    ("fuck off loser", 1),
    ("biến mẹ đi", 1),
    ("vô duyên mất dạy", 1),
    ("thần kinh à", 1),

    # Non-toxic (0)
    ("hay quá trời ơi", 0),
    ("phim này thú vị thật", 0),
    ("mọi người ơi đoạn này hài quá", 0),
    ("cho mình hỏi tên phim với", 0),
    ("chào cả phòng nhé", 0),
    ("chán quá đoạn này hơi dài", 0),
    ("phim hơi buồn nhưng ý nghĩa", 0),
    ("lag xíu rồi mọi người", 0),
    ("cảm ơn bạn nhiều", 0),
    ("tuyệt vời 10 điểm", 0),
    ("hello everyone nice to meet you", 0),
    ("this part is a bit boring", 0),
    ("love this soundtrack", 0),
    ("đoạn này hơi khó hiểu", 0),
    ("tua lại đoạn 05:20 đi", 0),
    ("hôm nay đông vui ghê", 0),
    ("tạm biệt mọi người nhé", 0),
    ("diễn viên đóng đạt quá", 0),
    ("âm thanh hơi nhỏ chút", 0),
    ("chúc cả nhà xem phim vui vẻ", 0),
]

TOXIC_KEYWORDS = {
    "ngu", "óc chó", "cút", "vô học", "khốn nạn", "rác rưởi",
    "điên", "súc vật", "mất dạy", "idiot", "stupid", "dumbass",
    "fuck", "shit", "bitch", "trash"
}


def normalize_text(text: str) -> str:
    text = text.lower().strip()
    text = re.sub(r"\s+", " ", text)
    return text


class WatchPartyNLPModel:
    def __init__(self):
        self.sent_vectorizer = TfidfVectorizer(ngram_range=(1, 2), min_df=1)
        self.sent_clf = LogisticRegression(max_iter=500, C=2.0)

        self.toxic_vectorizer = TfidfVectorizer(ngram_range=(1, 2), min_df=1)
        self.toxic_clf = LogisticRegression(max_iter=500, C=2.5)

        self.eval_metrics: Dict[str, Any] = {}
        self.inference_count = 0
        self.total_latency_ms = 0.0

        self._train_and_evaluate()

    def _train_and_evaluate(self):
        # 1. Sentiment model train & eval
        s_texts = [normalize_text(t) for t, _ in SENTIMENT_DATA]
        s_labels = [l for _, l in SENTIMENT_DATA]

        X_tr, X_te, y_tr, y_te = train_test_split(
            s_texts, s_labels, test_size=0.25, random_state=42, stratify=s_labels
        )
        X_tr_vec = self.sent_vectorizer.fit_transform(X_tr)
        self.sent_clf.fit(X_tr_vec, y_tr)
        y_pred = self.sent_clf.predict(self.sent_vectorizer.transform(X_te))

        sent_acc = round(float(accuracy_score(y_te, y_pred)), 4)
        sent_f1 = round(float(f1_score(y_te, y_pred, average="weighted")), 4)

        # Retrain on full dataset for production inference
        X_full_s = self.sent_vectorizer.fit_transform(s_texts)
        self.sent_clf.fit(X_full_s, s_labels)

        # 2. Toxicity model train & eval
        t_texts = [normalize_text(t) for t, _ in TOXIC_DATA]
        t_labels = [l for _, l in TOXIC_DATA]

        Xt_tr, Xt_te, yt_tr, yt_te = train_test_split(
            t_texts, t_labels, test_size=0.25, random_state=42, stratify=t_labels
        )
        Xt_tr_vec = self.toxic_vectorizer.fit_transform(Xt_tr)
        self.toxic_clf.fit(Xt_tr_vec, yt_tr)
        yt_pred = self.toxic_clf.predict(self.toxic_vectorizer.transform(Xt_te))

        tox_acc = round(float(accuracy_score(yt_te, yt_pred)), 4)
        tox_prec = round(float(precision_score(yt_te, yt_pred, zero_division=0)), 4)
        tox_rec = round(float(recall_score(yt_te, yt_pred, zero_division=0)), 4)
        tox_f1 = round(float(f1_score(yt_te, yt_pred, zero_division=0)), 4)

        # Retrain on full dataset
        X_full_t = self.toxic_vectorizer.fit_transform(t_texts)
        self.toxic_clf.fit(X_full_t, t_labels)

        self.eval_metrics = {
            "modelName": "TF-IDF (1,2-gram) + LogisticRegression",
            "sentiment": {
                "datasetSize": len(SENTIMENT_DATA),
                "accuracy": sent_acc,
                "f1Weighted": sent_f1,
            },
            "toxicity": {
                "datasetSize": len(TOXIC_DATA),
                "accuracy": tox_acc,
                "precision": tox_prec,
                "recall": tox_rec,
                "f1Score": tox_f1,
            },
        }

    def predict(self, text: str) -> Dict[str, Any]:
        start = time.perf_counter()
        clean = normalize_text(text)

        # Sentiment prediction
        s_vec = self.sent_vectorizer.transform([clean])
        s_probs = self.sent_clf.predict_proba(s_vec)[0]
        s_classes = list(self.sent_clf.classes_)
        best_idx = int(s_probs.argmax())
        sentiment = str(s_classes[best_idx])
        confidence = round(float(s_probs[best_idx]), 3)

        # Toxicity prediction (ML probability + keyword safety net)
        t_vec = self.toxic_vectorizer.transform([clean])
        t_prob = float(self.toxic_clf.predict_proba(t_vec)[0][1])
        has_keyword = any(kw in clean for kw in TOXIC_KEYWORDS)
        toxic_score = round(max(t_prob, 0.92 if has_keyword else 0.0), 3)
        is_toxic = toxic_score >= 0.62

        if is_toxic:
            sentiment = "negative"

        latency_ms = round((time.perf_counter() - start) * 1000, 2)
        self.inference_count += 1
        self.total_latency_ms += latency_ms

        return {
            "sentiment": sentiment,
            "confidence": confidence,
            "isToxic": is_toxic,
            "toxicScore": toxic_score,
            "latencyMs": latency_ms,
            "model": "TF-IDF + LogisticRegression",
        }

    def get_metrics(self) -> Dict[str, Any]:
        avg_lat = (
            round(self.total_latency_ms / self.inference_count, 2)
            if self.inference_count > 0
            else 0.0
        )
        return {
            **self.eval_metrics,
            "runtime": {
                "inferenceCount": self.inference_count,
                "avgLatencyMs": avg_lat,
            },
        }


nlp_model = WatchPartyNLPModel()
