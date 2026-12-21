import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { ConnectDB } from "@/app/config/db";
import { authenticateRequest } from "@/app/lib/mobileAuth";
import NotificationModel from "@/app/modals/notificationModel";
import NotificationActivityModel from "@/app/modals/notificationActivityModel";
import { PartnerModel } from "@/app/modals/Partner";

function getInboxLaunchDate(): Date | null {
  const raw = process.env.NOTIFICATIONS_INBOX_LAUNCH_AT?.trim();
  if (!raw) return null;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export async function GET(req: NextRequest) {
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

    const userId = new mongoose.Types.ObjectId(rawUserId);

    await ConnectDB();

    const searchParams = req.nextUrl.searchParams;
    const rawPage = parseInt(searchParams.get("page") || "1", 10);
    const rawLimit = parseInt(searchParams.get("limit") || "20", 10);
    const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
    const limit =
      Number.isFinite(rawLimit) && rawLimit > 0
        ? Math.min(rawLimit, 50)
        : 20;
    const unreadOnly = searchParams.get("unreadOnly") === "true";

    const launchAt = getInboxLaunchDate();

    const baseQuery: Record<string, unknown> = {
      $or: [
        { targetType: "all" },
        { targetType: "specific", "recipients.userId": userId },
      ],
    };

    if (launchAt) {
      baseQuery.createdAt = { $gte: launchAt };
    }

    // Load all notification IDs this user has already opened in activity log
    const openedActivities = (await NotificationActivityModel.find({
      userId,
      openedAt: { $exists: true, $ne: null },
    })
      .select("notificationId")
      .lean()) as unknown as Array<{ notificationId: mongoose.Types.ObjectId }>;

    const openedIds = openedActivities.map((a) => a.notificationId);

    const unreadFilter: Record<string, unknown> = {
      ...baseQuery,
      ...(openedIds.length > 0 ? { _id: { $nin: openedIds } } : {}),
      $nor: [
        {
          targetType: "specific",
          recipients: { $elemMatch: { userId, seen: true } },
        },
      ],
    };

    const listQuery = unreadOnly ? unreadFilter : baseQuery;

    const [total, unreadCount, rawNotifications] = await Promise.all([
      NotificationModel.countDocuments(listQuery),
      NotificationModel.countDocuments(unreadFilter),
      NotificationModel.find(listQuery)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .select(
          "title body link destinationType destinationId destinationUrl buttonLabel targetType recipients createdAt",
        )
        .lean() as Promise<any[]>,
    ]);

    const notificationIds = rawNotifications.map((n) => n._id);

    // Fetch per-user activity records for the current page
    const activityDocs = notificationIds.length
      ? ((await NotificationActivityModel.find({
          userId,
          notificationId: { $in: notificationIds },
        })
          .select("notificationId openedAt openedFrom tappedAt bookedAt")
          .lean()) as unknown as Array<{
          notificationId: mongoose.Types.ObjectId;
          openedAt?: Date;
          openedFrom?: "push" | "inbox";
          tappedAt?: Date;
          bookedAt?: Date;
        }>)
      : [];

    const activityMap = new Map(
      activityDocs.map((a) => [String(a.notificationId), a]),
    );

    // Resolve partnerLink for any partner notifications on this page
    const partnerIds = rawNotifications
      .filter(
        (n) =>
          n.destinationType === "partner" &&
          typeof n.destinationId === "string" &&
          mongoose.Types.ObjectId.isValid(n.destinationId),
      )
      .map((n) => new mongoose.Types.ObjectId(n.destinationId));

    const partnerDocs = partnerIds.length
      ? ((await PartnerModel.find({ _id: { $in: partnerIds } })
          .select("link")
          .lean()) as Array<{ _id: mongoose.Types.ObjectId; link?: string }>)
      : [];

    const partnerLinkMap = new Map<string, string>();
    for (const p of partnerDocs) {
      if (typeof p.link === "string" && p.link.trim() !== "") {
        partnerLinkMap.set(String(p._id), p.link.trim());
      }
    }

    const notifications = rawNotifications.map((n) => {
      const idStr = String(n._id);
      const activity = activityMap.get(idStr);

      let recipientSeen = false;
      let recipientSeenAt: Date | null = null;
      if (n.targetType === "specific" && Array.isArray(n.recipients)) {
        const entry = n.recipients.find(
          (r: any) => String(r.userId) === rawUserId,
        );
        if (entry?.seen) {
          recipientSeen = true;
          recipientSeenAt = entry.seenAt ?? null;
        }
      }

      const seen = Boolean(activity?.openedAt) || recipientSeen;
      const seenAt = activity?.openedAt ?? recipientSeenAt ?? null;

      const partnerLink =
        n.destinationType === "partner" && n.destinationId
          ? partnerLinkMap.get(n.destinationId)
          : undefined;

      return {
        _id: idStr,
        title: n.title,
        body: n.body,
        ...(n.link ? { link: n.link } : {}),
        ...(n.destinationType ? { destinationType: n.destinationType } : {}),
        ...(n.destinationId ? { destinationId: n.destinationId } : {}),
        ...(n.destinationUrl ? { destinationUrl: n.destinationUrl } : {}),
        ...(partnerLink ? { partnerLink } : {}),
        ...(n.buttonLabel ? { buttonLabel: n.buttonLabel } : {}),
        targetType: n.targetType,
        seen,
        seenAt,
        openedFrom: activity?.openedFrom ?? null,
        tappedAt: activity?.tappedAt ?? null,
        bookedAt: activity?.bookedAt ?? null,
        createdAt: n.createdAt,
      };
    });

    return NextResponse.json({
      success: true,
      notifications,
      unreadCount,
      pagination: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Error fetching mobile notifications:", error);
    return NextResponse.json(
      { error: "Failed to fetch notifications" },
      { status: 500 },
    );
  }
}
