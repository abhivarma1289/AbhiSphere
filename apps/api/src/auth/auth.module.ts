import { Module, MiddlewareConsumer, RequestMethod } from '@nestjs/common';
import { FirebaseService } from '../common/firebase.service';
import { AuthMiddleware } from './auth.middleware';

@Module({
  providers: [FirebaseService],
  exports: [FirebaseService],
})
export class AuthModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(AuthMiddleware)
      .exclude(
        { path: 'health', method: RequestMethod.ALL },
        { path: 'docs', method: RequestMethod.ALL },
        { path: 'docs-json', method: RequestMethod.ALL },
        // ⏰ these two have their own check: the scheduler's secret header / a signed notification token
        { path: 'reminders/tick', method: RequestMethod.POST },
        { path: 'reminders/action', method: RequestMethod.POST },
        { path: 'sync/alerts', method: RequestMethod.POST }, // 🔄 Gmail script: its own sync key
        { path: 'sync/sms', method: RequestMethod.POST }, // 📱 MacroDroid: its own sync key
        { path: 'calls/twilio/voice', method: RequestMethod.POST }, // 📞 Twilio: its signature + our token
        { path: 'calls/twilio/gather', method: RequestMethod.POST },
      )
      .forRoutes('*');
  }
}
