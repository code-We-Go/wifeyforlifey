import mongoose, { Schema, Document } from "mongoose";

export type NotificationOpenSource = "push" | "inbox";

export interface INotificationActivity extends Document {
  userId: mongoose.Types.ObjectId;
  notificationId: mongoose.Types.ObjectId;
  openedAt?: Date;
  openedFrom?: NotificationOpenSource;
  tappedAt?: Date;
  bookedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const NotificationActivitySchema = new Schema<INotificationActivity>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "users",
      required: true,
    },
    notificationId: {
      type: Schema.Types.ObjectId,
      ref: "notifications",
      required: true,
    },
    openedAt: {
      type: Date,
      required: false,
    },
    openedFrom: {
      type: String,
      enum: ["push", "inbox"],
      required: false,
    },
    tappedAt: {
      type: Date,
      required: false,
    },
    bookedAt: {
      type: Date,
      required: false,
    },
  },
  {
    timestamps: true,
    collection: "notificationActivity",
  },
);

// Strictly one activity document per user per notification
NotificationActivitySchema.index(
  { userId: 1, notificationId: 1 },
  { unique: true },
);

// TTL: auto-expire after 90 days (matches notifications collection)
NotificationActivitySchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: 60 * 60 * 24 * 90 },
);

const NotificationActivityModel =
  mongoose.models.notificationActivity ||
  mongoose.model<INotificationActivity>(
    "notificationActivity",
    NotificationActivitySchema,
  );

export default NotificationActivityModel;
