import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { ConnectDB } from "@/app/config/db";
import { authenticateRequest } from "@/app/lib/mobileAuth";
import NotificationModel from "@/app/modals/notificationModel";
import NotificationStatsModel from "@/app/modals/notificationStatsModel";
import NotificationActivityModel, {
  NotificationOpenSource,
} from "@/app/modals/notificationActivityModel";

type ActivityAction = "opened" | "tapped" | "booked";

const VALID_ACTIONS: ActivityAction[] = ["opened", "tapped", "booked"];
const VALID_SOURCES: NotificationOpenSource[] = ["push", "inbox"];

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: number }).code === 11000
  );
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { isAuthenticated, user: authUser } = await authenticateRequest(req);

    if (!isAuthenticated || !authUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rawUserId = authUser._id ? authUser._id.toString() : authUser.id;
    if (!rawUserId || !mongoose.Types.ObjectId.isValid(rawUserId)) {
      return NextResponse.json(
        { error: "Invalid user ID" },
        { status: 400 },
      );
    }

    const { id } = await params;
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json(
        { error: "Invalid notification ID" },
        { status: 400 },
      );
    }

    let body: { action?: string; source?: string };
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON body" },
        { status: 400 },
      );
    }

    const rawAction = typeof body.action === "string" ? body.action.trim() : "";
    if (!VALID_ACTIONS.includes(rawAction as ActivityAction)) {
      return NextResponse.json(
        {
          error: `Invalid action. Must be one of: ${VALID_ACTIONS.join(", ")}`,
        },
        { status: 400 },
      );
    }
    const action = rawAction as ActivityAction;

    let source: NotificationOpenSource = "inbox";
    if (action === "opened" && body.source !== undefined) {
      const rawSource =
        typeof body.source === "string" ? body.source.trim() : "";
      if (!VALID_SOURCES.includes(rawSource as NotificationOpenSource)) {
        return NextResponse.json(
          {
            error: `Invalid source. Must be one of: ${VALID_SOURCES.join(", ")}`,
          },
          { status: 400 },
        );
      }
      source = rawSource as NotificationOpenSource;
    }

    await ConnectDB();

    const userId = new mongoose.Types.ObjectId(rawUserId);
    const notificationId = new mongoose.Types.ObjectId(id);

    const [liveNotification, statsDoc] = await Promise.all([
      NotificationModel.findById(notificationId)
        .select("targetType recipients.userId")
        .lean() as Promise<{
        _id: mongoose.Types.ObjectId;
        targetType: "all" | "specific";
        recipients?: Array<{ userId: mongoose.Types.ObjectId }>;
      } | null>,
      NotificationStatsModel.findOne({ notificationId })
        .select("_id targetType")
        .lean() as Promise<{
        _id: mongoose.Types.ObjectId;
        targetType: "all" | "specific";
      } | null>,
    ]);

    if (!liveNotification && !statsDoc) {
      return NextResponse.json(
        { error: "Notification not found" },
        { status: 404 },
      );
    }

    // If the live notification targets specific users, verify eligibility
    if (liveNotification?.targetType === "specific") {
      const isRecipient = liveNotification.recipients?.some(
        (r) => String(r.userId) === rawUserId,
      );
      if (!isRecipient) {
        return NextResponse.json(
          { error: "Notification not found for this user" },
          { status: 404 },
        );
      }
    }

    const now = new Date();
    const fieldName =
      action === "opened"
        ? "openedAt"
        : action === "tapped"
          ? "tappedAt"
          : "bookedAt";

    const updateSet: Record<string, unknown> = { [fieldName]: now };
    if (action === "opened") {
      updateSet.openedFrom = source;
    }

    // Atomic once-per-(userId, notificationId, action) recording
    let recorded = false;
    try {
      const res = await NotificationActivityModel.updateOne(
        {
          userId,
          notificationId,
          [fieldName]: { $exists: false },
        },
        { $set: updateSet },
        { upsert: true },
      );
      recorded = res.upsertedCount === 1 || res.modifiedCount === 1;
    } catch (err) {
      // Duplicate key error means the activity doc already exists with fieldName set
      if (!isDuplicateKeyError(err)) {
        throw err;
      }
      recorded = false;
    }

    // Increment permanent notificationStats counter only on first occurrence
    if (recorded) {
      const statsField =
        action === "opened"
          ? source === "push"
            ? "openedFromPush"
            : "openedFromInbox"
          : action;

      await NotificationStatsModel.updateOne(
        { notificationId },
        { $inc: { [statsField]: 1 } },
      );
    }

    // Keep recipients[].seen in sync on specific-user notifications
    if (action === "opened" && liveNotification?.targetType === "specific") {
      await NotificationModel.updateOne(
        {
          _id: notificationId,
          recipients: { $elemMatch: { userId, seen: false } },
        },
        {
          $set: {
            "recipients.$.seen": true,
            "recipients.$.seenAt": now,
          },
        },
      );
    }

    return NextResponse.json({
      success: true,
      recorded,
      notificationId: id,
      action,
      ...(action === "opened" ? { source } : {}),
    });
  } catch (error) {
    console.error("Error recording notification activity:", error);
    return NextResponse.json(
      { error: "Failed to record notification activity" },
      { status: 500 },
    );
  }
}
