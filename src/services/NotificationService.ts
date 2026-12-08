import { AppDataSource } from "../config/data-source";
import { User } from "../entities/User";
import { Notification } from "../entities/Notification";
export const notificationTypes = ["task.assigned", "task.updated", "meeting.invited", "message.received"];
export async function notifyUser(userId: string, type: string, title: string, body: string,m=AppDataSource.manager) {
 const user = await m.getRepository(User).findOneBy({ id: userId });
 if (!user || user.preferences?.notifications === false || user.preferences?.mutedNotificationTypes?.includes(type)) return;
 const repo = m.getRepository(Notification);
 return repo.save(repo.create({ userId, type, title, body }));
}
